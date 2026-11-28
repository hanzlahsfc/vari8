// W2-A2 workspace exercise-library read surface; G16 adds create.
import { z } from "zod";

import { ApiError, defineApiV1Route } from "@/lib/api/v1";
import {
  createExerciseLibraryItem,
  listExerciseLibraryItems,
  rejectCatalogOnlyLibraryFields,
} from "@/lib/exercise/library";

/**
 * GET /api/v1/workspaces/:workspaceId/exercise-library
 * POST /api/v1/workspaces/:workspaceId/exercise-library
 *
 * The coach-editable exercise library for the training program editor.
 * `library.manage` scopes it to workspace staff (owner and coach);
 * clients are denied (403) by the capability matrix, and a
 * foreign-workspace caller fails the member check the same way.
 *
 * POST creates one item from the writeable row columns;
 * `createdByMemberId` is the caller's resolved workspace membership,
 * never the body. Catalog-only fields reject 400 with the field named.
 */
export const dynamic = "force-dynamic";

const paramsSchema = z.object({
  workspaceId: z.string().min(1),
});

const createBodySchema = z.object({
  name: z.string().min(1).max(120),
  muscle: z.string().min(1),
  secondaryMuscles: z.array(z.string()).optional(),
  notes: z.string().optional(),
  catalogItemId: z.string().min(1).nullish(),
  demoMediaId: z.string().min(1).nullish(),
  archivedAt: z.iso
    .datetime()
    .nullish()
    .transform((value) => (value == null ? value : new Date(value))),
});

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "invalid_input");
  }
}

export const GET = defineApiV1Route({
  capability: "library.manage",
  params: paramsSchema,
  handler: async ({ params }) =>
    listExerciseLibraryItems({ workspaceId: params.workspaceId }),
});

export const POST = defineApiV1Route({
  capability: "library.manage",
  params: paramsSchema,
  handler: async (ctx) => {
    const raw = await readJson(ctx.request);
    rejectCatalogOnlyLibraryFields(raw);
    const body = createBodySchema.parse(raw);
    return createExerciseLibraryItem({
      workspaceId: ctx.workspace.workspaceId,
      createdByMemberId: ctx.workspace.memberId,
      name: body.name,
      muscle: body.muscle,
      secondaryMuscles: body.secondaryMuscles,
      notes: body.notes,
      catalogItemId: body.catalogItemId,
      demoMediaId: body.demoMediaId,
      archivedAt: body.archivedAt,
    });
  },
});
