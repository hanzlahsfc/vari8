// W2-A2 - workspace exercise-library read; G16 adds the write path.
//
// The workspace-scoped coach library (ExerciseLibraryItem) backs the
// training program editor's exercise picker. Reads and writes are plain
// scoped queries: the route capability (`library.manage`) resolves
// workspace membership and role before this runs; there is no
// per-client consent gate on workspace-owned reference data.
//
// Writeable fields are the existing row columns only. The catalog
// columns the canvas carries on `ExerciseDefinition` (equipment,
// movementPattern, position, primaryTarget, additionalTargets) belong
// to G17's schema work, so a request naming any of them is rejected
// with the field named instead of silently dropped.

import { ZodError } from "zod";

import type { PrismaClient } from "@prisma/client";

import { ApiError } from "../api/v1";
import { prisma as defaultPrisma } from "../db";

export type ExerciseLibraryEntry = {
  id: string;
  name: string;
  muscle: string;
  secondaryMuscles: string[];
  notes: string;
  catalogItemId: string | null;
  demoMediaId: string | null;
  createdByMemberId: string;
  revision: number;
  archivedAt: Date | null;
};

const ENTRY_SELECT = {
  id: true,
  name: true,
  muscle: true,
  secondaryMuscles: true,
  notes: true,
  catalogItemId: true,
  demoMediaId: true,
  createdByMemberId: true,
  revision: true,
  archivedAt: true,
} as const;

const CATALOG_ONLY_FIELDS = [
  "equipment",
  "movementPattern",
  "position",
  "primaryTarget",
  "additionalTargets",
] as const;

function fieldIssue(field: string, message: string): never {
  throw new ZodError([
    { code: "custom", path: [field], message, input: undefined },
  ]);
}

/**
 * Reject a write body that names a catalog-only (G17) field. The
 * 400 carries the field in `error.issues[].path` via the route
 * funnel's ZodError serialization.
 */
export function rejectCatalogOnlyLibraryFields(body: unknown): void {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return;
  }
  for (const field of CATALOG_ONLY_FIELDS) {
    if (field in body) {
      fieldIssue(
        field,
        `${field} is a catalog field and is not writeable on exercise library items`,
      );
    }
  }
}

export type ExerciseLibraryWriteFields = {
  name?: string;
  muscle?: string;
  secondaryMuscles?: string[];
  notes?: string;
  catalogItemId?: string | null;
  demoMediaId?: string | null;
  archivedAt?: Date | null;
};

/**
 * Reference checks for the two writeable links. `catalogItemId` is
 * existence-only (the pin survives the catalog row via SetNull);
 * `demoMediaId` must point at a MediaObject in the same workspace.
 * Either failure is a 400 naming the field, never a 500 from the FK.
 */
async function requireWriteTargets(
  db: PrismaClient,
  workspaceId: string,
  fields: ExerciseLibraryWriteFields,
): Promise<void> {
  if (fields.catalogItemId != null) {
    const catalog = await db.exerciseCatalogItem.findUnique({
      where: { id: fields.catalogItemId },
      select: { id: true },
    });
    if (!catalog) {
      fieldIssue(
        "catalogItemId",
        "catalogItemId does not reference a catalog row",
      );
    }
  }
  if (fields.demoMediaId != null) {
    const media = await db.mediaObject.findFirst({
      // Same live-object rule every sibling media lookup enforces:
      // a soft-deleted row cannot back a demo.
      where: { id: fields.demoMediaId, workspaceId, deletedAt: null },
      select: { id: true },
    });
    if (!media) {
      fieldIssue(
        "demoMediaId",
        "demoMediaId does not reference a media object in this workspace",
      );
    }
  }
}

export async function listExerciseLibraryItems(
  input: { workspaceId: string },
  deps: { db?: PrismaClient } = {},
): Promise<ExerciseLibraryEntry[]> {
  const db = deps.db ?? defaultPrisma;
  return db.exerciseLibraryItem.findMany({
    where: { workspaceId: input.workspaceId, archivedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: ENTRY_SELECT,
  });
}

export async function createExerciseLibraryItem(
  input: {
    workspaceId: string;
    createdByMemberId: string;
    name: string;
    muscle: string;
    secondaryMuscles?: string[];
    notes?: string;
    catalogItemId?: string | null;
    demoMediaId?: string | null;
    archivedAt?: Date | null;
  },
  deps: { db?: PrismaClient } = {},
): Promise<ExerciseLibraryEntry> {
  const db = deps.db ?? defaultPrisma;
  await requireWriteTargets(db, input.workspaceId, input);
  const { workspaceId, createdByMemberId, ...fields } = input;
  return db.exerciseLibraryItem.create({
    // revision stays at the column default of 1 on create.
    data: { workspaceId, createdByMemberId, ...fields },
    select: ENTRY_SELECT,
  });
}

export async function updateExerciseLibraryItem(
  input: {
    workspaceId: string;
    itemId: string;
    fields: ExerciseLibraryWriteFields;
  },
  deps: { db?: PrismaClient } = {},
): Promise<ExerciseLibraryEntry> {
  const db = deps.db ?? defaultPrisma;
  // One scoped lookup: a missing or foreign item is 404 before any
  // reference check can leak validity for a row the caller cannot see.
  const existing = await db.exerciseLibraryItem.findFirst({
    where: { id: input.itemId, workspaceId: input.workspaceId },
    select: { id: true },
  });
  if (!existing) throw new ApiError(404, "not_found");
  await requireWriteTargets(db, input.workspaceId, input.fields);
  // The scoped update applies the write atomically; count 0 can only be
  // a concurrent delete and reads the same 404 the lookup emits.
  const updated = await db.exerciseLibraryItem.updateMany({
    where: { id: input.itemId, workspaceId: input.workspaceId },
    data: { ...input.fields, revision: { increment: 1 } },
  });
  if (updated.count === 0) throw new ApiError(404, "not_found");
  const row = await db.exerciseLibraryItem.findUnique({
    where: { id: input.itemId },
    select: ENTRY_SELECT,
  });
  // A null echo means a concurrent delete between updateMany and
  // this read; a later concurrent PATCH can surface a newer
  // revision here. Both are accepted races, never a wrong row.
  if (!row) throw new ApiError(404, "not_found");
  return row;
}
