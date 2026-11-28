// G16 workspace exercise-library item write surface.
import { z } from "zod";

import { ApiError, defineApiV1Route } from "@/lib/api/v1";
import {
  rejectCatalogOnlyLibraryFields,
  updateExerciseLibraryItem,
} from "@/lib/exercise/library";

/**
 * PATCH /api/v1/workspaces/:workspaceId/exercise-library/:itemId
 *
 * Edits the writeable row columns on one library item; at least one
 * field is required and every successful write bumps `revision`.
 * Archive is `archivedAt` here only: setting a timestamp archives,
 * `null` restores; there is no DELETE route. The lookup is scoped by
 * id and workspaceId, so a missing or foreign item is 404.
 * `library.manage` scopes it to workspace staff the same way the
 * collection route does; catalog-only fields reject 400 with the
 * field named.
 */
export const dynamic = "force-dynamic";

const paramsSchema = z.object({
  workspaceId: z.string().min(1),
  itemId: z.string().min(1),
});

const patchBodySchema = z
  .object({
    name: z.string().min(1).max(120).optional(),
    muscle: z.string().min(1).optional(),
    secondaryMuscles: z.array(z.string()).optional(),
    notes: z.string().optional(),
    catalogItemId: z.string().min(1).nullish(),
    demoMediaId: z.string().min(1).nullish(),
    archivedAt: z.iso
      .datetime()
      .nullish()
      .transform((value) => (value == null ? value : new Date(value))),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: "at least one writeable field is required",
  });

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "invalid_input");
  }
}

export const PATCH = defineApiV1Route({
  capability: "library.manage",
  params: paramsSchema,
  handler: async (ctx) => {
    const raw = await readJson(ctx.request);
    rejectCatalogOnlyLibraryFields(raw);
    const body = patchBodySchema.parse(raw);
    return updateExerciseLibraryItem({
      workspaceId: ctx.workspace.workspaceId,
      itemId: ctx.params.itemId,
      fields: body,
    });
  },
});
