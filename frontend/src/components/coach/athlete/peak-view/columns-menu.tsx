"use client";

/**
 * Peak-view Columns dialog. It is the tracker's column editor for one block:
 * the same parameter catalog and the same create-parameter dialog, plus the
 * sheet's built-in prescription columns and the coach-defined ones. Layout
 * changes apply to this block; "Save as my default" copies the layout to the
 * coach's workspace preferences.
 */

import { ChevronDown, ChevronUp, Plus, Settings2, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  Input as Vari8Input,
  Select as Vari8Select,
} from "../../../vari8/components";
import {
  defaultDecimals,
  defaultSummary,
} from "../../client-tracker-preview/preview-model";
import { CustomParameterDialog } from "../../custom-parameter-dialog";
import {
  allParameters,
  type Parameter,
  type PeakBlock,
  type PeakColumn,
  type PrescriptionColumn,
  setCustomParameters,
  uid,
  updateCustomParameterDefinition,
} from "../../model";
import { useCoach } from "../../store";
import { Button, Dialog, IconButton } from "../../ui";

const BUILT_IN_LABELS: Record<string, string> = {
  carbs: "Carbs",
  protein: "Protein",
  fat: "Fat",
  calories: "kcal",
  salt: "Salt",
  water: "Water",
  session: "Session",
  intensity: "Intensity",
  cardio: "Cardio",
  steps: "Steps",
  posing: "Posing",
  peel: "Peel",
  shave: "Shave",
  travel: "Travel",
  photos: "Photos",
};

const BUILT_IN_GROUPS: Record<string, string> = {
  carbs: "peak-group-nutrition",
  protein: "peak-group-nutrition",
  fat: "peak-group-nutrition",
  calories: "peak-group-nutrition",
  salt: "peak-group-electrolytes",
  water: "peak-group-electrolytes",
  session: "peak-group-training",
  intensity: "peak-group-training",
  cardio: "peak-group-expenditure",
  steps: "peak-group-expenditure",
  posing: "peak-group-more",
  peel: "peak-group-more",
  shave: "peak-group-more",
  travel: "peak-group-more",
  photos: "peak-group-more",
};

const PRESCRIPTION_GROUPS: Record<PrescriptionColumn["group"], string> = {
  nutrition: "peak-group-nutrition",
  electrolytes: "peak-group-electrolytes",
  training: "peak-group-training",
  expenditure: "peak-group-expenditure",
  more: "peak-group-more",
};

const PARAMETER_GROUPS: Record<string, string> = {
  "Weight basics": "peak-group-bodyweight",
  Nutrition: "peak-group-nutrition",
  Fluids: "peak-group-electrolytes",
  "Salt & sodium": "peak-group-electrolytes",
  Peak: "peak-group-more",
};

const BUILT_INS: { name: keyof typeof BUILT_IN_LABELS; column: PeakColumn }[] =
  [
    {
      name: "carbs",
      column: {
        source: { builtIn: "carbs" },
        side: "both",
        unit: "g",
        decimals: 0,
        summary: "avg",
      },
    },
    {
      name: "protein",
      column: {
        source: { builtIn: "protein" },
        side: "both",
        unit: "g",
        decimals: 0,
        summary: "avg",
      },
    },
    {
      name: "fat",
      column: {
        source: { builtIn: "fat" },
        side: "both",
        unit: "g",
        decimals: 0,
        summary: "avg",
      },
    },
    {
      name: "calories",
      column: {
        source: { builtIn: "calories" },
        side: "both",
        unit: "kcal",
        decimals: 0,
        summary: "avg",
      },
    },
    {
      name: "salt",
      column: {
        source: { builtIn: "salt" },
        side: "both",
        unit: "g",
        decimals: 1,
        summary: "avg",
        tolerancePercent: 10,
      },
    },
    {
      name: "water",
      column: {
        source: { builtIn: "water" },
        side: "both",
        unit: "L",
        decimals: 1,
        summary: "avg",
        tolerancePercent: 10,
      },
    },
    {
      name: "session",
      column: { source: { builtIn: "session" }, side: "prescribed" },
    },
    {
      name: "intensity",
      column: { source: { builtIn: "intensity" }, side: "prescribed" },
    },
    {
      name: "cardio",
      column: {
        source: { builtIn: "cardio" },
        side: "both",
        unit: "min",
        decimals: 0,
        summary: "sum",
      },
    },
    {
      name: "steps",
      column: {
        source: { builtIn: "steps" },
        side: "both",
        decimals: 0,
        summary: "avg",
      },
    },
    {
      name: "posing",
      column: {
        source: { builtIn: "posing" },
        side: "both",
        unit: "min",
        decimals: 0,
        summary: "avg",
      },
    },
    {
      name: "peel",
      column: { source: { builtIn: "peel" }, side: "both", summary: "count" },
    },
    {
      name: "shave",
      column: { source: { builtIn: "shave" }, side: "both", summary: "count" },
    },
    {
      name: "travel",
      column: { source: { builtIn: "travel" }, side: "prescribed" },
    },
    {
      name: "photos",
      column: {
        source: { builtIn: "photos" },
        side: "tracked",
        log: "both",
        summary: "none",
      },
    },
  ];

function sourceKey(column: PeakColumn): string {
  const source = column.source;
  if ("builtIn" in source) return `builtIn:${source.builtIn}`;
  if ("parameterId" in source) return `parameter:${source.parameterId}`;
  return `prescription:${source.prescriptionColumnId}`;
}

function columnLabel(
  column: PeakColumn,
  state: ReturnType<typeof useCoach>["state"],
): string {
  const source = column.source;
  if ("builtIn" in source)
    return BUILT_IN_LABELS[source.builtIn] ?? source.builtIn;
  if ("parameterId" in source) {
    const parameter = allParameters().find(
      (item) => item.id === source.parameterId,
    );
    const short: Record<string, string> = {
      weight: "Bodyweight AM",
      "weight-pm": "Bodyweight PM",
      "salt-intake": "Salt",
      "sodium-intake": "Sodium",
      "cardio-duration": "Cardio",
      "posing-minutes": "Posing",
      "peak-symptoms": "Symptoms",
    };
    return short[source.parameterId] ?? parameter?.name ?? source.parameterId;
  }
  const prescription = (state.prescriptionColumns ?? []).find(
    (item) => item.id === source.prescriptionColumnId,
  );
  return prescription?.label ?? "Prescription";
}

type PeakLayoutGroup = {
  id: string;
  label: string;
  columnIds: string[];
  collapsed?: boolean;
};

function sourceDescription(column: PeakColumn): string {
  if ("builtIn" in column.source) return "Built-in";
  if ("parameterId" in column.source) return "Tracker parameter";
  return "Coach prescription";
}

function parameterColumn(parameter: Parameter): PeakColumn {
  const unit = parameter.units[0] ?? "";
  const evening = new Set([
    "water",
    "salt-intake",
    "sodium-intake",
    "carbs",
    "protein",
    "fat",
    "calories",
    "steps",
    "cardio-duration",
    "posing-minutes",
    "peak-symptoms",
    "look",
    "look-score",
  ]);
  return {
    source: { parameterId: parameter.id },
    side: "tracked",
    log:
      parameter.id === "weight"
        ? "morning"
        : parameter.id === "weight-pm"
          ? "evening"
          : evening.has(parameter.id)
            ? "evening"
            : "morning",
    ...(unit ? { unit } : {}),
    decimals: defaultDecimals(parameter),
    summary: defaultSummary(parameter),
    ...(parameter.inputType === "multi-choice" ||
    parameter.inputType === "choice" ||
    parameter.inputType === "text"
      ? { summary: "none" as const }
      : {}),
  };
}

function groupForParameter(parameter: Parameter): string {
  return PARAMETER_GROUPS[parameter.group] ?? "peak-group-more";
}

export function ColumnsDialog({
  block,
  onClose,
}: {
  block: PeakBlock;
  onClose: () => void;
}) {
  const { state, setState, toast } = useCoach();
  const [search, setSearch] = useState("");
  const [settingsId, setSettingsId] = useState<string | null>(null);
  const [newGroup, setNewGroup] = useState("");
  const [prescriptionOpen, setPrescriptionOpen] = useState(false);
  const [prescriptionLabel, setPrescriptionLabel] = useState("");
  const [prescriptionUnit, setPrescriptionUnit] = useState("");
  const [prescriptionKind, setPrescriptionKind] =
    useState<PrescriptionColumn["kind"]>("number");
  const [prescriptionGroup, setPrescriptionGroup] =
    useState<PrescriptionColumn["group"]>("training");
  const [createParameter, setCreateParameter] = useState(false);

  const updateBlock = (update: (current: PeakBlock) => PeakBlock) =>
    setState((current) => ({
      ...current,
      peakBlocks: (current.peakBlocks ?? []).map((candidate) =>
        candidate.id === block.id ? update(candidate) : candidate,
      ),
    }));

  const applyLayout = (groups: PeakLayoutGroup[]) =>
    updateBlock((current) => ({
      ...current,
      layout: { ...current.layout, groups },
    }));

  const addColumn = (id: string, column: PeakColumn, groupId: string) =>
    updateBlock((current) => {
      const groups = current.layout.groups.map((group) => ({
        ...group,
        columnIds: [...group.columnIds],
      }));
      if (groups.some((group) => group.columnIds.includes(id))) return current;
      let target = groups.find((group) => group.id === groupId);
      if (!target) {
        target = groups.find((group) =>
          group.label.toLowerCase().includes("more"),
        );
      }
      if (!target) {
        target = { id: "peak-group-more", label: "More", columnIds: [] };
        groups.push(target);
      }
      target.columnIds.push(id);
      return {
        ...current,
        columns: current.columns[id]
          ? current.columns
          : { ...current.columns, [id]: column },
        layout: { ...current.layout, groups },
      };
    });

  // Off-by-default columns already have a definition on the block, so reuse
  // that id when the source matches; only a different source needs a new id.
  const columnIdFor = (preferred: string, column: PeakColumn) => {
    const existing = block.columns[preferred];
    if (!existing) return preferred;
    return sourceKey(existing) === sourceKey(column)
      ? preferred
      : `add-${preferred}`;
  };

  const removeColumn = (id: string) =>
    updateBlock((current) => {
      const columns = { ...current.columns };
      delete columns[id];
      return {
        ...current,
        columns,
        layout: {
          ...current.layout,
          groups: current.layout.groups.map((group) => ({
            ...group,
            columnIds: group.columnIds.filter((columnId) => columnId !== id),
          })),
        },
      };
    });

  const patchColumn = (id: string, patch: Partial<PeakColumn>) =>
    updateBlock((current) => ({
      ...current,
      columns: {
        ...current.columns,
        [id]: { ...current.columns[id], ...patch },
      },
    }));

  const moveGroup = (index: number, direction: -1 | 1) =>
    updateBlock((current) => {
      const groups = current.layout.groups.map((group) => ({
        ...group,
        columnIds: [...group.columnIds],
      }));
      const target = index + direction;
      if (target < 0 || target >= groups.length) return current;
      const [entry] = groups.splice(index, 1);
      groups.splice(target, 0, entry);
      return { ...current, layout: { ...current.layout, groups } };
    });

  const moveColumn = (
    groupIndex: number,
    columnIndex: number,
    direction: -1 | 1,
  ) =>
    updateBlock((current) => {
      const groups = current.layout.groups.map((group) => ({
        ...group,
        columnIds: [...group.columnIds],
      }));
      const group = groups[groupIndex];
      if (!group) return current;
      const target = columnIndex + direction;
      if (target >= 0 && target < group.columnIds.length) {
        const [id] = group.columnIds.splice(columnIndex, 1);
        group.columnIds.splice(target, 0, id);
      } else if (target < 0 && groupIndex > 0) {
        const [id] = group.columnIds.splice(columnIndex, 1);
        const previous = groups[groupIndex - 1];
        previous.columnIds.push(id);
      } else if (
        target >= group.columnIds.length &&
        groupIndex < groups.length - 1
      ) {
        const [id] = group.columnIds.splice(columnIndex, 1);
        const following = groups[groupIndex + 1];
        following.columnIds.unshift(id);
      }
      return { ...current, layout: { ...current.layout, groups } };
    });

  const removeGroup = (index: number) =>
    updateBlock((current) => {
      if (current.layout.groups.length <= 1) return current;
      const groups = current.layout.groups.map((group) => ({
        ...group,
        columnIds: [...group.columnIds],
      }));
      const [removed] = groups.splice(index, 1);
      const destination = groups[Math.max(0, index - 1)];
      destination.columnIds.push(...removed.columnIds);
      return { ...current, layout: { ...current.layout, groups } };
    });

  const addGroup = () => {
    const label = newGroup.trim();
    if (!label) return;
    updateBlock((current) => ({
      ...current,
      layout: {
        ...current.layout,
        groups: [
          ...current.layout.groups,
          { id: uid("peak-group"), label, columnIds: [] },
        ],
      },
    }));
    setNewGroup("");
  };

  const existing = new Map<string, { id: string; column: PeakColumn }>();
  for (const group of block.layout.groups)
    for (const id of group.columnIds) {
      const column = block.columns[id];
      if (column) existing.set(sourceKey(column), { id, column });
    }

  const catalog = useMemo(() => {
    const query = search.trim().toLowerCase();
    const groups = new Map<string, Parameter[]>();
    for (const parameter of allParameters()) {
      if (parameter.archived) continue;
      if (query && !parameter.name.toLowerCase().includes(query)) continue;
      groups.set(parameter.group, [
        ...(groups.get(parameter.group) ?? []),
        parameter,
      ]);
    }
    return [...groups.entries()];
  }, [search]);

  const addParameter = (parameter: Parameter) => {
    const column = parameterColumn(parameter);
    addColumn(
      columnIdFor(parameter.id, column),
      column,
      groupForParameter(parameter),
    );
  };

  const addPrescription = () => {
    const label = prescriptionLabel.trim();
    if (!label) return;
    const id = uid("presc");
    const definition: PrescriptionColumn = {
      id,
      label,
      ...(prescriptionUnit.trim() ? { unit: prescriptionUnit.trim() } : {}),
      kind: prescriptionKind,
      group: prescriptionGroup,
    };
    setState((current) => ({
      ...current,
      prescriptionColumns: [...(current.prescriptionColumns ?? []), definition],
    }));
    addColumn(
      id,
      {
        source: { prescriptionColumnId: id },
        side: "prescribed",
        ...(definition.unit ? { unit: definition.unit } : {}),
        ...(prescriptionKind === "number"
          ? { decimals: 0 as const, summary: "avg" as const }
          : { summary: "none" as const }),
      },
      PRESCRIPTION_GROUPS[definition.group] ?? "peak-group-more",
    );
    setPrescriptionLabel("");
    setPrescriptionUnit("");
    setPrescriptionOpen(false);
    toast(`${label} column added`);
  };

  const saveDefault = () => {
    setState((current) => ({
      ...current,
      preferences: {
        ...current.preferences,
        peakLayout: structuredClone(block.layout),
      },
    }));
    toast("Peak layout saved as your default");
  };

  return (
    <>
      <Dialog title="Peak columns" onClose={onClose} wide>
        <p className="cd-muted">
          Columns come from the same parameter catalog as the normal tracker.
          Changes apply to this block; save the layout as your default when it
          should seed new blocks.
        </p>
        <div className="pkv-columns">
          <section className="pkv-columns-groups">
            <h3>Layout</h3>
            {block.layout.groups.map((group, groupIndex) => (
              <section className="pkv-colgroup" key={group.id}>
                <header className="pkv-colgroup-head">
                  <Vari8Input
                    label={`${group.label} group name`}
                    hideLabel
                    size="sm"
                    value={group.label}
                    onChange={(event) => {
                      const label = event.currentTarget.value;
                      const groups = block.layout.groups.map((candidate) =>
                        candidate.id === group.id
                          ? { ...candidate, label }
                          : candidate,
                      );
                      applyLayout(groups);
                    }}
                  />
                  <IconButton
                    label={`Move ${group.label} up`}
                    size="sm"
                    disabled={groupIndex === 0}
                    onClick={() => moveGroup(groupIndex, -1)}
                  >
                    <ChevronUp size={14} />
                  </IconButton>
                  <IconButton
                    label={`Move ${group.label} down`}
                    size="sm"
                    disabled={groupIndex === block.layout.groups.length - 1}
                    onClick={() => moveGroup(groupIndex, 1)}
                  >
                    <ChevronDown size={14} />
                  </IconButton>
                  <IconButton
                    label={
                      group.collapsed
                        ? `Expand ${group.label}`
                        : `Collapse ${group.label}`
                    }
                    size="sm"
                    onClick={() => {
                      const groups = block.layout.groups.map((candidate) =>
                        candidate.id === group.id
                          ? { ...candidate, collapsed: !candidate.collapsed }
                          : candidate,
                      );
                      applyLayout(groups);
                    }}
                  >
                    <ChevronDown
                      size={14}
                      style={{
                        rotate: group.collapsed ? "-90deg" : "0deg",
                      }}
                    />
                  </IconButton>
                  <IconButton
                    label={`Delete ${group.label}`}
                    size="sm"
                    disabled={block.layout.groups.length <= 1}
                    onClick={() => removeGroup(groupIndex)}
                  >
                    <Trash2 size={13} />
                  </IconButton>
                </header>
                <ul className="pkv-collist">
                  {group.columnIds.length === 0 && (
                    <li className="pkv-col-empty">No columns in this group.</li>
                  )}
                  {group.columnIds.map((columnId, columnIndex) => {
                    const column = block.columns[columnId];
                    if (!column) return null;
                    const open = settingsId === columnId;
                    return (
                      <li key={columnId} className="pkv-colrow">
                        <div className="pkv-colrow-main">
                          <span className="pkv-colrow-name">
                            <b>{columnLabel(column, state)}</b>
                            <small>
                              {sourceDescription(column)}
                              {column.unit ? ` · ${column.unit}` : ""}
                            </small>
                          </span>
                          <IconButton
                            label={`Move ${columnLabel(column, state)} up`}
                            size="sm"
                            onClick={() =>
                              moveColumn(groupIndex, columnIndex, -1)
                            }
                          >
                            <ChevronUp size={13} />
                          </IconButton>
                          <IconButton
                            label={`Move ${columnLabel(column, state)} down`}
                            size="sm"
                            onClick={() =>
                              moveColumn(groupIndex, columnIndex, 1)
                            }
                          >
                            <ChevronDown size={13} />
                          </IconButton>
                          <IconButton
                            label={`Settings for ${columnLabel(column, state)}`}
                            size="sm"
                            aria-expanded={open}
                            onClick={() =>
                              setSettingsId(open ? null : columnId)
                            }
                          >
                            <Settings2 size={13} />
                          </IconButton>
                          <IconButton
                            label={`Remove ${columnLabel(column, state)}`}
                            size="sm"
                            onClick={() => removeColumn(columnId)}
                          >
                            <Trash2 size={13} />
                          </IconButton>
                        </div>
                        {open && (
                          <div className="pkv-colsettings">
                            <div className="pkv-colsetting">
                              <span>Side</span>
                              <Vari8Select
                                label={`${columnLabel(column, state)} side`}
                                hideLabel
                                size="sm"
                                value={column.side}
                                disabled={
                                  "parameterId" in column.source ||
                                  "prescriptionColumnId" in column.source
                                }
                                onValueChange={(value) =>
                                  patchColumn(columnId, {
                                    side: value as PeakColumn["side"],
                                  })
                                }
                                options={[
                                  { value: "prescribed", label: "Prescribed" },
                                  { value: "tracked", label: "Tracked" },
                                  { value: "both", label: "Both" },
                                ]}
                              />
                            </div>
                            <div className="pkv-colsetting">
                              <span>Log</span>
                              <Vari8Select
                                label={`${columnLabel(column, state)} log slot`}
                                hideLabel
                                size="sm"
                                value={column.log ?? "morning"}
                                disabled={column.side === "prescribed"}
                                onValueChange={(value) =>
                                  patchColumn(columnId, {
                                    log: value as PeakColumn["log"],
                                  })
                                }
                                options={[
                                  { value: "morning", label: "Morning" },
                                  { value: "evening", label: "Evening" },
                                  { value: "both", label: "Both" },
                                  { value: "not-asked", label: "Not asked" },
                                ]}
                              />
                            </div>
                            <div className="pkv-colsetting">
                              <span>Unit</span>
                              <Vari8Input
                                label={`${columnLabel(column, state)} unit`}
                                hideLabel
                                size="sm"
                                value={column.unit ?? ""}
                                onChange={(event) =>
                                  patchColumn(columnId, {
                                    unit:
                                      event.currentTarget.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div className="pkv-colsetting">
                              <span>Decimals</span>
                              <Vari8Select
                                label={`${columnLabel(column, state)} decimals`}
                                hideLabel
                                size="sm"
                                value={String(column.decimals ?? 0)}
                                onValueChange={(value) =>
                                  patchColumn(columnId, {
                                    decimals: Number(value) as 0 | 1 | 2,
                                  })
                                }
                                options={[
                                  { value: "0", label: "0" },
                                  { value: "1", label: "1" },
                                  { value: "2", label: "2" },
                                ]}
                              />
                            </div>
                            <div className="pkv-colsetting">
                              <span>Summary</span>
                              <Vari8Select
                                label={`${columnLabel(column, state)} weekly summary`}
                                hideLabel
                                size="sm"
                                value={column.summary ?? "none"}
                                onValueChange={(value) =>
                                  patchColumn(columnId, {
                                    summary: value as PeakColumn["summary"],
                                  })
                                }
                                options={[
                                  { value: "avg", label: "Average" },
                                  { value: "sum", label: "Sum" },
                                  { value: "count", label: "Count" },
                                  { value: "none", label: "None" },
                                ]}
                              />
                            </div>
                            <div className="pkv-colsetting">
                              <span>Tolerance</span>
                              <Vari8Input
                                label={`${columnLabel(column, state)} tolerance percent`}
                                hideLabel
                                size="sm"
                                type="number"
                                min={0}
                                max={100}
                                value={String(column.tolerancePercent ?? 10)}
                                onChange={(event) =>
                                  patchColumn(columnId, {
                                    tolerancePercent:
                                      Number(event.currentTarget.value) || 0,
                                  })
                                }
                              />
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
            <div className="pkv-addgroup">
              <Vari8Input
                label="New group name"
                hideLabel
                size="sm"
                value={newGroup}
                placeholder="New group"
                onChange={(event) => setNewGroup(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") addGroup();
                }}
              />
              <Button size="sm" onClick={addGroup} disabled={!newGroup.trim()}>
                <Plus size={14} /> Add group
              </Button>
            </div>
          </section>

          <section className="pkv-columns-catalog">
            <h3>Add columns</h3>
            <Vari8Input
              label="Search columns"
              size="sm"
              value={search}
              placeholder="Search the parameter catalog"
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
            <div className="pkv-catalog-scroll">
              <div className="pkv-catalog-group">
                <h4>Built-in</h4>
                <ul>
                  {BUILT_INS.filter(
                    (entry) =>
                      !search.trim() ||
                      BUILT_IN_LABELS[entry.name]
                        ?.toLowerCase()
                        .includes(search.trim().toLowerCase()),
                  ).map((entry) => {
                    const key = `builtIn:${entry.name}`;
                    const present = existing.get(key);
                    return (
                      <li key={entry.name}>
                        <span>{BUILT_IN_LABELS[entry.name]}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            present
                              ? removeColumn(present.id)
                              : addColumn(
                                  columnIdFor(entry.name, entry.column),
                                  structuredClone(entry.column),
                                  BUILT_IN_GROUPS[entry.name] ??
                                    "peak-group-more",
                                )
                          }
                        >
                          {present ? "Remove" : "Add"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
              {(state.prescriptionColumns ?? []).length > 0 && (
                <div className="pkv-catalog-group">
                  <h4>Coach prescriptions</h4>
                  <ul>
                    {(state.prescriptionColumns ?? []).map((definition) => {
                      const key = `prescription:${definition.id}`;
                      const present = existing.get(key);
                      return (
                        <li key={definition.id}>
                          <span>
                            {definition.label}
                            {definition.unit ? ` · ${definition.unit}` : ""}
                          </span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              present
                                ? removeColumn(present.id)
                                : addColumn(
                                    columnIdFor(definition.id, {
                                      source: {
                                        prescriptionColumnId: definition.id,
                                      },
                                      side: "prescribed",
                                      ...(definition.unit
                                        ? { unit: definition.unit }
                                        : {}),
                                    }),
                                    {
                                      source: {
                                        prescriptionColumnId: definition.id,
                                      },
                                      side: "prescribed",
                                      ...(definition.unit
                                        ? { unit: definition.unit }
                                        : {}),
                                    },
                                    PRESCRIPTION_GROUPS[definition.group],
                                  )
                            }
                          >
                            {present ? "Remove" : "Add"}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {catalog.map(([group, parameters]) => (
                <div className="pkv-catalog-group" key={group}>
                  <h4>{group}</h4>
                  <ul>
                    {parameters.map((parameter) => {
                      const key = `parameter:${parameter.id}`;
                      const present = existing.get(key);
                      return (
                        <li key={parameter.id}>
                          <span>{parameter.name}</span>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              present
                                ? removeColumn(present.id)
                                : addParameter(parameter)
                            }
                          >
                            {present ? "Remove" : "Add"}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <div className="pkv-catalog-actions">
              <Button size="sm" onClick={() => setCreateParameter(true)}>
                <Plus size={14} /> Create parameter
              </Button>
              <Button size="sm" onClick={() => setPrescriptionOpen(true)}>
                <Plus size={14} /> Add prescription column
              </Button>
            </div>
            {prescriptionOpen && (
              <div className="pkv-prescription-form">
                <Vari8Input
                  label="Column label"
                  size="sm"
                  value={prescriptionLabel}
                  placeholder="Andr."
                  onChange={(event) =>
                    setPrescriptionLabel(event.currentTarget.value)
                  }
                />
                <Vari8Input
                  label="Unit (optional)"
                  size="sm"
                  value={prescriptionUnit}
                  placeholder="mg"
                  onChange={(event) =>
                    setPrescriptionUnit(event.currentTarget.value)
                  }
                />
                <Vari8Select
                  label="Type"
                  size="sm"
                  value={prescriptionKind}
                  onValueChange={(value) =>
                    setPrescriptionKind(value as PrescriptionColumn["kind"])
                  }
                  options={[
                    { value: "number", label: "Number" },
                    { value: "text", label: "Text" },
                    { value: "tick", label: "Tick" },
                  ]}
                />
                <Vari8Select
                  label="Group"
                  size="sm"
                  value={prescriptionGroup}
                  onValueChange={(value) =>
                    setPrescriptionGroup(value as PrescriptionColumn["group"])
                  }
                  options={[
                    { value: "nutrition", label: "Nutrition" },
                    { value: "electrolytes", label: "Electrolytes" },
                    { value: "training", label: "Training" },
                    { value: "expenditure", label: "Expenditure" },
                    { value: "more", label: "More" },
                  ]}
                />
                <div className="pkv-prescription-actions">
                  <Button size="sm" onClick={() => setPrescriptionOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={addPrescription}
                    disabled={!prescriptionLabel.trim()}
                  >
                    Add column
                  </Button>
                </div>
              </div>
            )}
          </section>
        </div>
        <div className="cd-dialog-actions pkv-cols-footer">
          <Button onClick={saveDefault}>Save as my default</Button>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
      {createParameter && (
        <CustomParameterDialog
          group="Peak"
          usage={{ templates: 0, clients: 0, total: 0 }}
          onClose={() => setCreateParameter(false)}
          onSave={(parameter) => {
            setState((current) =>
              (current.customParameters ?? []).some(
                (item) => item.id === parameter.id,
              )
                ? updateCustomParameterDefinition(current, parameter)
                : setCustomParameters(current, [
                    ...(current.customParameters ?? []),
                    parameter,
                  ]),
            );
            const column = parameterColumn(parameter);
            addColumn(
              columnIdFor(parameter.id, column),
              column,
              groupForParameter(parameter),
            );
            setCreateParameter(false);
            toast(`${parameter.name} created`);
          }}
          onArchive={() => setCreateParameter(false)}
          onDelete={() => setCreateParameter(false)}
        />
      )}
    </>
  );
}
