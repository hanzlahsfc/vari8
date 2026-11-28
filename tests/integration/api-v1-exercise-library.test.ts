import { execFileSync } from "node:child_process";

import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { auth } from "../../lib/auth/server";
import { hashPassword } from "../../lib/password";
import {
  GET as GET_LIST,
  POST as POST_CREATE,
} from "../../app/api/v1/workspaces/[workspaceId]/exercise-library/route";
import { PATCH as PATCH_ITEM } from "../../app/api/v1/workspaces/[workspaceId]/exercise-library/[itemId]/route";

/**
 * G16 (W2FE6 audit group 5) behavioral contract on real PG: POST creates
 * workspace-scoped exercise library items, PATCH updates them and bumps
 * revision, archive is PATCH archivedAt served by the existing list
 * filter, catalog-only fields and foreign/unknown references reject 400
 * with the field named, a foreign item id is 404, a caller without
 * library.manage fails 403 before any write and no session is 401.
 */
const url = process.env.INTEGRATION_DATABASE_URL;
const enabled = typeof url === "string" && url.length > 0;
const BASE = "http://127.0.0.1:3000";

function authed(
  path: string,
  method: string,
  token: string | null,
  body?: unknown,
) {
  return new Request(`${BASE}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const COLLECTION = (workspaceId: string) =>
  `/api/v1/workspaces/${workspaceId}/exercise-library`;

const getList = (workspaceId: string, token: string | null) =>
  GET_LIST(authed(COLLECTION(workspaceId), "GET", token), {
    params: Promise.resolve({ workspaceId }),
  });

const postCreate = (workspaceId: string, token: string | null, body: unknown) =>
  POST_CREATE(authed(COLLECTION(workspaceId), "POST", token, body), {
    params: Promise.resolve({ workspaceId }),
  });

const patchItem = (
  workspaceId: string,
  itemId: string,
  token: string | null,
  body: unknown,
) =>
  PATCH_ITEM(
    authed(`${COLLECTION(workspaceId)}/${itemId}`, "PATCH", token, body),
    { params: Promise.resolve({ workspaceId, itemId }) },
  );

function issuePaths(body: unknown): string[] {
  const issues = (body as { error?: { issues?: { path: string }[] } }).error
    ?.issues;
  return (issues ?? []).map((issue) => issue.path);
}

describe.skipIf(!enabled)(
  "G16 /api/v1 exercise-library create + update (real PG)",
  () => {
    let prisma: PrismaClient;
    let n = 0;
    const PASSWORD = "fixture-pass-1";

    async function signInToken(email: string) {
      const res = await auth.handler(
        new Request(`${BASE}/api/auth/sign-in/email`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": `10.240.1.${++n}`,
          },
          body: JSON.stringify({ email, password: PASSWORD }),
        }),
      );
      expect(res.status).toBe(200);
      const token = res.headers.get("set-auth-token");
      expect(token).toBeTruthy();
      return token as string;
    }

    async function member(
      workspaceId: string,
      role: "WORKSPACE_OWNER" | "COACH" | "CLIENT",
    ) {
      const tag = `m${++n}_${Date.now()}`;
      const email = `${tag}@example.test`;
      const user = await prisma.user.create({
        data: { email, passwordHash: "fixture", name: tag, status: "ACTIVE" },
      });
      await prisma.account.create({
        data: {
          userId: user.id,
          accountId: user.id,
          providerId: "credential",
          password: await hashPassword(PASSWORD),
        },
      });
      const membership = await prisma.workspaceMember.create({
        data: { workspaceId, userId: user.id, role, status: "ACTIVE" },
      });
      return { user, email, membership };
    }

    async function workspace() {
      const tag = `ws${++n}_${Date.now()}`;
      return prisma.workspace.create({
        data: { name: tag, slug: tag, status: "ACTIVE" },
      });
    }

    async function mediaObject(workspaceId: string) {
      const tag = `media${++n}_${Date.now()}`;
      return prisma.mediaObject.create({
        data: {
          workspaceId,
          kind: "VIDEO",
          storageKey: `test/${tag}`,
          fileName: `${tag}.mp4`,
          contentType: "video/mp4",
          byteSize: BigInt(128),
        },
      });
    }

    async function catalogItem() {
      const tag = `${++n}_${Date.now()}`;
      return prisma.exerciseCatalogItem.create({
        data: {
          sourceId: 800_000 + n,
          rowFingerprint: `fp-${tag}`,
          name: `Catalog row ${tag}`,
        },
      });
    }

    beforeAll(async () => {
      execFileSync("npx", ["prisma", "migrate", "deploy"], {
        stdio: "pipe",
        env: { ...process.env, DATABASE_URL: url as string },
      });
      prisma = new PrismaClient({
        datasources: { db: { url: url as string } },
      });
      await prisma.$executeRawUnsafe(
        'TRUNCATE "exercise_library_item","media_object","exercise_catalog_item","rate_limit","verifications","sessions","accounts","audit_event","client_profile","client_assignment","access_token","workspace_member","workspace","users" RESTART IDENTITY CASCADE',
      );
    });

    afterAll(async () => {
      await prisma?.$disconnect();
    });

    it("create returns the stored item and the list serves it", async () => {
      const ws = await workspace();
      const coach = await member(ws.id, "COACH");
      const token = await signInToken(coach.email);
      const media = await mediaObject(ws.id);
      const catalog = await catalogItem();

      // A body-carried createdByMemberId must never take: the member id is
      // resolved server-side from the caller's workspace membership.
      const res = await postCreate(ws.id, token, {
        name: "Paused Back Squat",
        muscle: "quads",
        secondaryMuscles: ["glutes", "adductors"],
        notes: "3s pause in the hole",
        catalogItemId: catalog.id,
        demoMediaId: media.id,
        createdByMemberId: "foreign-member-id",
        revision: 99,
      });
      expect(res.status).toBe(200);
      const item = await res.json();
      expect(item).toMatchObject({
        name: "Paused Back Squat",
        muscle: "quads",
        secondaryMuscles: ["glutes", "adductors"],
        notes: "3s pause in the hole",
        catalogItemId: catalog.id,
        demoMediaId: media.id,
        createdByMemberId: coach.membership.id,
        revision: 1,
        archivedAt: null,
      });

      const list = await getList(ws.id, token);
      expect(list.status).toBe(200);
      const listBody = await list.json();
      const listed = listBody.find((row: { id: string }) => row.id === item.id);
      expect(listed).toBeTruthy();
      expect(listed.demoMediaId).toBe(media.id);
    });

    it("update round-trips writeable fields, bumps revision, archives via the list filter", async () => {
      const ws = await workspace();
      const coach = await member(ws.id, "COACH");
      const token = await signInToken(coach.email);
      const media = await mediaObject(ws.id);
      const catalog = await catalogItem();

      const created = await (
        await postCreate(ws.id, token, {
          name: "Incline Press",
          muscle: "chest",
        })
      ).json();
      expect(created.revision).toBe(1);

      const patched = await patchItem(ws.id, created.id, token, {
        name: "Incline Dumbbell Press",
        muscle: "upper chest",
        secondaryMuscles: ["front delts", "triceps"],
        notes: "neutral grip",
        catalogItemId: catalog.id,
        demoMediaId: media.id,
      });
      expect(patched.status).toBe(200);
      const patchedBody = await patched.json();
      expect(patchedBody).toMatchObject({
        id: created.id,
        name: "Incline Dumbbell Press",
        muscle: "upper chest",
        secondaryMuscles: ["front delts", "triceps"],
        notes: "neutral grip",
        catalogItemId: catalog.id,
        demoMediaId: media.id,
        revision: 2,
        archivedAt: null,
      });
      // The server-set creator never moves on update.
      expect(patchedBody.createdByMemberId).toBe(coach.membership.id);

      // Archive is PATCH archivedAt only; the list's existing filter
      // drops archived rows, and clearing it restores the item.
      const archived = await patchItem(ws.id, created.id, token, {
        archivedAt: "2026-11-04T12:00:00.000Z",
      });
      expect(archived.status).toBe(200);
      const archivedBody = await archived.json();
      expect(archivedBody.archivedAt).toBe("2026-11-04T12:00:00.000Z");
      expect(archivedBody.revision).toBe(3);

      const listAfterArchive = await (await getList(ws.id, token)).json();
      expect(
        listAfterArchive.find((row: { id: string }) => row.id === created.id),
      ).toBeUndefined();

      const restored = await patchItem(ws.id, created.id, token, {
        archivedAt: null,
      });
      expect(restored.status).toBe(200);
      const restoredBody = await restored.json();
      expect(restoredBody.archivedAt).toBeNull();
      expect(restoredBody.revision).toBe(4);
      const listAfterRestore = await (await getList(ws.id, token)).json();
      expect(
        listAfterRestore.find((row: { id: string }) => row.id === created.id),
      ).toBeTruthy();
    });

    it("rejects catalog-only fields, unknown and foreign references, and foreign items", async () => {
      const ws = await workspace();
      const foreignWs = await workspace();
      const coach = await member(ws.id, "COACH");
      const token = await signInToken(coach.email);
      const foreignMedia = await mediaObject(foreignWs.id);
      const foreignMember = await member(foreignWs.id, "COACH");
      const foreignItem = await prisma.exerciseLibraryItem.create({
        data: {
          workspaceId: foreignWs.id,
          name: "Foreign Row",
          muscle: "back",
          createdByMemberId: foreignMember.membership.id,
        },
      });

      // Catalog-only (G17) write fields reject 400 naming the field.
      for (const field of [
        "equipment",
        "movementPattern",
        "position",
        "primaryTarget",
        "additionalTargets",
      ]) {
        const res = await postCreate(ws.id, token, {
          name: "G17 write attempt",
          muscle: "chest",
          [field]: "barbell",
        });
        expect(res.status).toBe(400);
        expect(issuePaths(await res.json())).toContain(field);
        const patch = await patchItem(ws.id, foreignItem.id, token, {
          [field]: "barbell",
        });
        expect(patch.status).toBe(400);
        expect(issuePaths(await patch.json())).toContain(field);
      }

      // A MediaObject outside the workspace rejects 400 naming demoMediaId.
      const foreignDemo = await postCreate(ws.id, token, {
        name: "Foreign demo",
        muscle: "chest",
        demoMediaId: foreignMedia.id,
      });
      expect(foreignDemo.status).toBe(400);
      expect(issuePaths(await foreignDemo.json())).toContain("demoMediaId");

      // A soft-deleted MediaObject in the workspace is not a live demo.
      const deletedMedia = await mediaObject(ws.id);
      await prisma.mediaObject.update({
        where: { id: deletedMedia.id },
        data: { deletedAt: new Date() },
      });
      const deadDemo = await postCreate(ws.id, token, {
        name: "Deleted demo",
        muscle: "chest",
        demoMediaId: deletedMedia.id,
      });
      expect(deadDemo.status).toBe(400);
      expect(issuePaths(await deadDemo.json())).toContain("demoMediaId");

      const deadDemoPatch = await patchItem(ws.id, "any-item-id", token, {
        demoMediaId: deletedMedia.id,
      });
      // The item does not exist, so 404 wins over the field check.
      expect(deadDemoPatch.status).toBe(404);

      // The same field checks bind on a real item, before any write.
      const realItem = await postCreate(ws.id, token, {
        name: "Reference target",
        muscle: "chest",
      });
      expect(realItem.status).toBe(200);
      const realItemId = (await realItem.json()).id as string;

      const patchDeadMedia = await patchItem(ws.id, realItemId, token, {
        demoMediaId: deletedMedia.id,
      });
      expect(patchDeadMedia.status).toBe(400);
      expect(issuePaths(await patchDeadMedia.json())).toContain("demoMediaId");
      const patchBadCatalog = await patchItem(ws.id, realItemId, token, {
        catalogItemId: "cat-missing-000",
      });
      expect(patchBadCatalog.status).toBe(400);
      expect(issuePaths(await patchBadCatalog.json())).toContain(
        "catalogItemId",
      );
      // A rejected write must not have bumped revision.
      const untouched = await prisma.exerciseLibraryItem.findUniqueOrThrow({
        where: { id: realItemId },
        select: { revision: true },
      });
      expect(untouched.revision).toBe(1);

      // An unknown catalog id rejects 400 naming catalogItemId, never a 500.
      const unknownCatalog = await postCreate(ws.id, token, {
        name: "Unknown catalog",
        muscle: "chest",
        catalogItemId: "clx-missing-catalog-row",
      });
      expect(unknownCatalog.status).toBe(400);
      expect(issuePaths(await unknownCatalog.json())).toContain(
        "catalogItemId",
      );

      // A foreign-workspace item id is 404 on PATCH.
      const foreignPatch = await patchItem(ws.id, foreignItem.id, token, {
        name: "Cross-workspace write",
      });
      expect(foreignPatch.status).toBe(404);

      // An empty PATCH has no writeable field and rejects 400.
      const emptyPatch = await patchItem(ws.id, "any-item-id", token, {});
      expect(emptyPatch.status).toBe(400);

      // A non-ISO archivedAt rejects 400 naming archivedAt.
      const badArchive = await postCreate(ws.id, token, {
        name: "Bad archive stamp",
        muscle: "chest",
        archivedAt: "next tuesday",
      });
      expect(badArchive.status).toBe(400);
      expect(issuePaths(await badArchive.json())).toContain("archivedAt");

      // Malformed JSON is a clean 400.
      const badJson = await POST_CREATE(
        new Request(`${BASE}${COLLECTION(ws.id)}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
          },
          body: "{not json",
        }),
        { params: Promise.resolve({ workspaceId: ws.id }) },
      );
      expect(badJson.status).toBe(400);

      // The one row is the PATCH-target fixture created inside this
      // test; every rejected call above wrote nothing.
      const rows = await prisma.exerciseLibraryItem.findMany({
        where: { workspaceId: ws.id },
      });
      expect(rows).toHaveLength(1);
    });

    it("a caller without library.manage fails 403 before any write; no session is 401", async () => {
      const ws = await workspace();
      const client = await member(ws.id, "CLIENT");
      const clientToken = await signInToken(client.email);

      const post = await postCreate(ws.id, clientToken, {
        name: "Client write",
        muscle: "chest",
      });
      expect(post.status).toBe(403);
      const patch = await patchItem(ws.id, "any-item-id", clientToken, {
        name: "x",
      });
      expect(patch.status).toBe(403);
      expect(
        await prisma.exerciseLibraryItem.count({
          where: { workspaceId: ws.id },
        }),
      ).toBe(0);

      const unauthenticated = await postCreate(ws.id, null, {
        name: "No session",
        muscle: "chest",
      });
      expect(unauthenticated.status).toBe(401);
      const unauthenticatedPatch = await patchItem(ws.id, "x", null, {
        name: "x",
      });
      expect(unauthenticatedPatch.status).toBe(401);
    });
  },
);
