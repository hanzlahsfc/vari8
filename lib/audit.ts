import { MemberRole, Prisma, PrismaClient } from "@prisma/client";

import { prisma } from "./db";
import {
  AccessDeniedError,
  authorizeCollection,
  type AuthorizationContext,
  type SessionLike,
} from "./auth/guard";
import type { ConsentKind } from "./consent";
import {
  createPrismaAuthorizationRepo,
  type PrismaLike,
} from "./workspace/access";
import { normalizeLimit } from "./workspace/clients";

/**
 * S1-E metadata-only audit logging.
 *
 * Audit events describe committed mutations of the consent and client-assignment
 * services. `writeAuditEvent` accepts a transaction client ONLY — it cannot run
 * outside the mutation transaction and it never swallows errors, so a failed
 * audit write rolls the business mutation back with it (no audit ⇒ no mutation).
 *
 * Metadata is constrained by a closed allowlist (`AuditMeta`) re-enforced at
 * runtime. Health values, free text, names, credentials, tokens, secrets, request
 * bodies, or arbitrary blobs can never be written. `actorUserId`/`actorRole`/
 * `workspaceId` come from the revalidated authorization context, never from
 * caller-supplied fields.
 *
 * Events are written only for `changed: true` mutations with `result: ALLOW`;
 * denied or failed attempts write nothing (denied-attempt auditing is deferred —
 * see docs/tasks/s1-e-audit.md). No route/action exposes audit or the audited
 * mutations; `assert*ExternallyExposable` still fails closed.
 */

export type AuditErrorCode =
  | "invalid_input"
  | "audit_metadata_forbidden"
  | "audit_write_failed"
  | "audit_not_wired_for_external_use";

export class AuditError extends Error {
  constructor(readonly code: AuditErrorCode) {
    super(code);
    this.name = "AuditError";
  }
}

export const AUDIT_ACTIONS = [
  "READ",
  "CREATE",
  "UPDATE",
  "DELETE",
  "EXPORT",
  "GRANT",
  "REVOKE",
  "INVITE",
  "ASSIGN",
  "DENY",
  "LOGIN",
  "PASSWORD_RESET",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Resource types audit events may reference (closed set for this slice). */
export const AUDIT_RESOURCE_TYPES = [
  "consent",
  "client_assignment",
  "access_token",
  "user",
  // S1-G: allowlist export events only — no erasure event types exist yet.
  "client_export",
  // P-008: onboarding form definition lifecycle events (IDs + structural
  // markers only — never draft payloads or answers).
  "onboarding_form",
  // P-013: onboarding-form assignment lifecycle events (IDs + structural
  // markers only — never form/client names, answers, or content). Terminal
  // states are recorded on the rows; the shared `status` vocabulary is not
  // widened for SUPERSEDED/CANCELLED (decision documented in P-013).
  "onboarding_assignment",
  // P-014: parameter/template definition + publish lifecycle (IDs +
  // structural markers only — never labels, options, draft JSON, or
  // parameter content).
  "parameter_definition",
  "coaching_template",
  "coaching_template_version",
  // P-016: client-setup template-assignment pin lifecycle (IDs + structural
  // markers only — never client names, template content, or labels).
  // meta.version carries the pinned template's versionSeq, never pin seq.
  "client_setup_pin",
  // P-021: DailyEntry revision creation (IDs + changed/count markers only —
  // never values, dates, labels, options, units, hashes, or fingerprints).
  "daily_entry",
  // P-023: first committed client onboarding submission (IDs + structural
  // markers only — never answer content, labels, option text, dates, or
  // consent detail). Replay writes no event.
  "onboarding_submission",
  // P-024 (decisions #86–#91): one terminal staff review acknowledgement
  // per onboarding submission (IDs + structural markers only — reviewer
  // member ID and the fact of acknowledgement; never answer content).
  "onboarding_submission_review",
  // P-025-A: Check-In form definition + publish/archive lifecycle (IDs +
  // structural markers only — never labels, options, draft JSON, or field
  // content).
  "checkin_form",
  // P-025-B: one-off Check-In instance schedule/cancel events (IDs +
  // structural markers only — never due-at beyond a coarse marker, never
  // answer content). Replay/cancel-idempotency writes no event.
  "checkin_instance",
  // CHECK-IN-RECURRENCE-I1 (decision #114): schedule-rule lifecycle
  // events (create / pause / resume / end / replacement). IDs +
  // structural markers only — never timezone, dates, times, or
  // weekday content. Generation writes `checkin_instance` CREATE
  // events; rule events carry no occurrence detail.
  "checkin_schedule_rule",
  // P-025-B: first committed Check-In client submission (IDs + structural
  // markers only — never answer content, labels, option text, dates, or
  // consent detail). Replay writes no event.
  "checkin_submission",
  // P-025-C: one terminal staff review acknowledgement per Check-In
  // submission (IDs + structural markers only — reviewer member ID and
  // the fact of acknowledgement; never answer content or notes). Also
  // the resource of the explicit staff detail READ audit (carried on
  // `checkin_submission`). Idempotent replay writes no event.
  "checkin_review",
  // DASHBOARD-I1 (decision #108): committed coach layout saves (IDs +
  // structural markers only — never widget settings, titles, or config
  // content). No-op saves and failed writes produce no event.
  "client_dashboard_layout",
  // CLIENT-TASKS-I1 (decision 109): task lifecycle mutations (IDs +
  // structural markers only — never task title or text). Idempotent
  // replays, denials and rollbacks write no event.
  "client_task",
  // HABITS-I1 (decision 110): habit lifecycle + log state mutations
  // (IDs, declared dates and status markers only — never habit name or
  // target text). Idempotent replays, denials and rollbacks write no
  // event.
  "habit",
  "habit_log",
  // CHECK-IN-FEEDBACK-I1: committed staff text feedback sends (IDs +
  // structural markers only — never feedback body text). Idempotent
  // replays (already_sent), idempotency conflicts, denials, and
  // rollbacks write no event.
  "checkin_feedback",
  // MEAL-PLAN-I1 (decision #115): meal-plan container lifecycle
  // (CREATE on first draft save, UPDATE on draft saves + timezone
  // changes — `changed` marker only) and published-version events
  // (CREATE + staff/client detail READ). IDs and structural markers
  // only (version, effective date, status, variant count) — never
  // meal text, labels, nutrition values, or timezone strings.
  "meal_plan",
  "meal_plan_version",
  // TRAINING-I1A (PROMPT 244): training-program container lifecycle
  // (CREATE on first draft save, UPDATE on draft saves + timezone
  // changes — `changed` marker only — and pending-leaf cancellation)
  // and published-version events (CREATE + staff/client detail READ).
  // IDs and structural markers only (version, effective date, status,
  // changed) — never prescription text, week/session content, or
  // timezone strings.
  "training_program",
  "training_program_version",
  // TRAINING-I1B-2 (PROMPT 266): dated-session booking lifecycle
  // (CREATE on explicit staff booking, UPDATE on date-move and cancel —
  // `changed` marker only). IDs and structural markers only (declared
  // date, pinned version seq, booked week) — never prescription text,
  // session content, or timezone strings.
  "training_session_booking",
  // PR-M3 (D26, O7, O13): coach note, coach task and tracker comment
  // lifecycle (CREATE/UPDATE/DELETE on mutation, UPDATE on restore —
  // `changed` marker and declared comment date only). IDs and structural
  // markers only — never note, task or comment body text.
  "coach_note",
  "coach_task",
  "tracker_comment",
  // TRK-NOTE (pair-3 port): per-day tracker note lifecycle follows the
  // tracker comment rule: CREATE/UPDATE/DELETE on mutation, `changed`
  // marker and declared date only, never the note body.
  "tracker_day_note",
  // PR-M1 (D27): client-profile lifecycle — archive and restore as UPDATE
  // with an ARCHIVED/ACTIVE status marker, retention-gated delete as DELETE
  // with a REMOVED marker. IDs + structural markers only — never names,
  // labels, archive reasons, or profile values.
  "client_profile",
  // PR-SUPP: saved supplement-plan lifecycle (CREATE on first save,
  // UPDATE on each whole-plan re-save, READ on detail views). IDs +
  // structural markers only (versionSeq = revision, count = item count)
  // — never plan names, product names, brands, timing, notes, statuses,
  // or URLs.
  "supplement_plan",
  // Issue #169 (Stage 5 card 07): activity-target version lifecycle
  // (CREATE on a new dated version, UPDATE on a same-day confirmed
  // replace: `changed` marker only). IDs and structural markers only,
  // never metric, kind, bounds, sessions or minutes values.
  "activity_target",
  // Card 09 (#173): nutrition-log lifecycle (CREATE on first save, UPDATE
  // on re-save, DELETE on clear; staff list reads carry no event). IDs +
  // structural markers only, never macro values or dates.
  "nutrition_log",
  // Card 10 (#175): IIFYM macro-target container lifecycle (CREATE on
  // first draft save, UPDATE on draft saves + timezone changes,
  // `changed` marker only) and published-version events (CREATE +
  // staff/client detail READ). IDs and structural markers only (version,
  // effective date, status, option count), never target values, labels,
  // or timezone strings.
  "iifym_plan",
  "iifym_plan_version",
  // PR-M10 (#176): client training session-log lifecycle (CREATE on start,
  // UPDATE on terminal transition + set saves, READ on the resume read).
  // IDs and structural markers only (performed date, pinned version seq,
  // booked week, terminal outcome): never set actuals, notes, or
  // prescription text.
  "training_session_log",
  "training_set_log",
  // W2-N9: temporary nutrition plan lifecycle (CREATE/READ/DELETE on the
  // dated overlay rows) - ids and structural markers only.
  "temporary_nutrition_plan",
] as const;
export type AuditResourceType = (typeof AUDIT_RESOURCE_TYPES)[number];

/** S1-F2B: actions permitted on ACCOUNT-scoped rows (closed set). */
export const ACCOUNT_AUDIT_ACTIONS = ["PASSWORD_RESET"] as const;
/** S1-F2B: resource types permitted on ACCOUNT-scoped rows (closed set). */
export const ACCOUNT_AUDIT_RESOURCES = ["user", "access_token"] as const;

export type AuditMeta = {
  kind?: ConsentKind;
  version?: string;
  changed?: boolean;
  count?: number;
  role?: "PRIMARY" | "COACH";
  status?: "ACTIVE" | "REMOVED" | "ARCHIVED" | "PUBLISHED";
  /** S1-F2C: the invited member role on invitation events (invitable roles only). */
  targetRole?: "COACH" | "ASSISTANT_COACH" | "CLIENT";
  /** S1-F2C repair: structural acceptance outcome on INVITE/access_token events. */
  acceptedAs?:
    "NEW_USER" | "JOINED" | "ALREADY_MEMBER" | "ACTIVATED" | "RESTORED";
  /** HABITS-I1: declared log date on habit_log events (YYYY-MM-DD only). */
  date?: string;
  /** HABITS-I1: the desired-state outcome written on habit_log events. */
  logStatus?: "DONE" | "SKIPPED" | "CLEARED";
  /** TRAINING-I1B-2: declared booking date on training_session_booking
   * events (YYYY-MM-DD only — the local calendar date, not an instant). */
  scheduledDate?: string;
  /** TRAINING-I1B-2: pinned published-version sequence on booking create. */
  versionSeq?: number;
  /** TRAINING-I1B-2: pinned prescription week on booking create. */
  bookedWeek?: number;
  /** PR-M10 (#176): terminal outcome recorded on a training session log
   * (the row's stored state: skipped and partial are states, not zeros). */
  sessionOutcome?: "COMPLETED" | "PARTIAL" | "SKIPPED";
};

/** S1-F2D: metadata allowed on ACCOUNT-scoped audit events only. Deliberately
 * separate from workspace `AuditMeta` — reset markers must never be
 * expressible on tenant-scoped rows. */
export type AccountAuditMeta = {
  /** Request-vs-consume marker on PASSWORD_RESET/access_token events. */
  resetStage?: "REQUESTED" | "COMPLETED";
};

export type AuditEventInput = {
  action: AuditAction;
  resourceType: AuditResourceType;
  resourceId?: string | null;
  subjectClientProfileId?: string | null;
  meta?: AuditMeta;
};

const FORBIDDEN_VALUE_SHAPES = [
  /@/, // email-shaped
  /^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/, // JWT-shaped
  /^bearer\s/i,
  /^[0-9a-f]{32,}$/i, // hex-token-shaped
];

/** Short flat structural string: no whitespace/email/token/blob shapes. */
function isStructuralString(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 64)
    return false;
  return !FORBIDDEN_VALUE_SHAPES.some((shape) => shape.test(value));
}

// Map, not a plain object: `get` is intrinsically own-key only, so
// `Object.prototype` members (constructor, toString, hasOwnProperty, …) can
// never resolve as validators.
const META_VALIDATORS = new Map<keyof AuditMeta, (v: unknown) => boolean>([
  ["kind", isStructuralString],
  ["version", isStructuralString],
  ["changed", (v) => typeof v === "boolean"],
  [
    "count",
    (v) =>
      typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1_000_000,
  ],
  ["role", (v) => v === "PRIMARY" || v === "COACH"],
  [
    "status",
    (v) =>
      v === "ACTIVE" ||
      v === "REMOVED" ||
      v === "ARCHIVED" ||
      v === "PUBLISHED",
  ],
  [
    "targetRole",
    (v) => v === "COACH" || v === "ASSISTANT_COACH" || v === "CLIENT",
  ],
  [
    "acceptedAs",
    (v) =>
      v === "NEW_USER" ||
      v === "JOINED" ||
      v === "ALREADY_MEMBER" ||
      v === "ACTIVATED" ||
      v === "RESTORED",
  ],
  // HABITS-I1: declared calendar date — grammar-locked, no prose.
  ["date", (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)],
  ["logStatus", (v) => v === "DONE" || v === "SKIPPED" || v === "CLEARED"],
  // TRAINING-I1B-2: declared booking date + pinned structural markers —
  // grammar-locked date, bounded integers; no prose.
  [
    "scheduledDate",
    (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v),
  ],
  [
    "versionSeq",
    (v) =>
      typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 10_000,
  ],
  [
    "bookedWeek",
    (v) => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 1_000,
  ],
  [
    "sessionOutcome",
    (v) => v === "COMPLETED" || v === "PARTIAL" || v === "SKIPPED",
  ],
]);

/** Account-scope metadata allowlist — a separate closed set. */
const ACCOUNT_META_VALIDATORS = new Map<
  keyof AccountAuditMeta,
  (v: unknown) => boolean
>([["resetStage", (v) => v === "REQUESTED" || v === "COMPLETED"]]);

/**
 * Account-scope metadata sanitization — same fail-closed shape rules as the
 * workspace sanitizer, but the allowlist is disjoint: `resetStage` lives only
 * here and workspace keys (kind/role/acceptedAs/…) are rejected here.
 */
export function sanitizeAccountAuditMeta(
  meta?: AccountAuditMeta,
): AccountAuditMeta | undefined {
  if (meta === undefined) return undefined;
  if (meta === null || typeof meta !== "object" || Array.isArray(meta))
    throw new AuditError("audit_metadata_forbidden");
  const proto = Object.getPrototypeOf(meta);
  if (proto !== Object.prototype && proto !== null)
    throw new AuditError("audit_metadata_forbidden");
  try {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(meta)) {
      const validator = ACCOUNT_META_VALIDATORS.get(
        key as keyof AccountAuditMeta,
      );
      if (validator === undefined || validator(value) !== true)
        throw new AuditError("audit_metadata_forbidden");
      Object.defineProperty(clean, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return clean as AccountAuditMeta;
  } catch (error) {
    if (error instanceof AuditError) throw error;
    throw new AuditError("audit_metadata_forbidden");
  }
}

/**
 * Fail-closed metadata allowlist. Unknown keys — including `Object.prototype`
 * member names supplied as own keys — forbidden value shapes, nested objects,
 * and non-plain inputs all throw `audit_metadata_forbidden`. Any exception
 * raised while enumerating or validating (e.g. a throwing getter) is normalized
 * to the same structural error; no raw `TypeError` escapes.
 */
export function sanitizeAuditMeta(meta?: AuditMeta): AuditMeta | undefined {
  if (meta === undefined) return undefined;
  if (meta === null || typeof meta !== "object" || Array.isArray(meta))
    throw new AuditError("audit_metadata_forbidden");
  const proto = Object.getPrototypeOf(meta);
  if (proto !== Object.prototype && proto !== null)
    throw new AuditError("audit_metadata_forbidden");
  try {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(meta)) {
      const validator = META_VALIDATORS.get(key as keyof AuditMeta);
      if (validator === undefined || validator(value) !== true)
        throw new AuditError("audit_metadata_forbidden");
      // defineProperty avoids `__proto__`/setter semantics: the key is already
      // allowlisted, but the clean object must never mutate its prototype.
      Object.defineProperty(clean, key, {
        value,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return clean as AuditMeta;
  } catch (error) {
    if (error instanceof AuditError) throw error;
    throw new AuditError("audit_metadata_forbidden");
  }
}

/** Pure event construction from the authorized context (never caller fields). */
export function buildAuditEvent(
  context: AuthorizationContext,
  input: AuditEventInput,
): Prisma.AuditEventUncheckedCreateInput {
  if (
    typeof context.workspaceId !== "string" ||
    context.workspaceId.length === 0
  )
    throw new AuditError("invalid_input");
  if (
    !(AUDIT_ACTIONS as readonly string[]).includes(input.action) ||
    !(AUDIT_RESOURCE_TYPES as readonly string[]).includes(input.resourceType)
  )
    throw new AuditError("audit_metadata_forbidden");
  const meta = sanitizeAuditMeta(input.meta);
  return {
    scope: "WORKSPACE",
    workspaceId: context.workspaceId,
    actorUserId: context.userId,
    actorRole: context.workspaceRole ?? null,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId ?? null,
    subjectClientProfileId: input.subjectClientProfileId ?? null,
    result: "ALLOW",
    reason: null,
    ip: null,
    ...(meta === undefined ? {} : { meta }),
  };
}

/**
 * Write an audit event inside the caller's transaction. Transaction-client only:
 * if this throws, the enclosing business mutation rolls back with it.
 */
export async function writeAuditEvent(
  tx: Prisma.TransactionClient,
  context: AuthorizationContext,
  input: AuditEventInput,
): Promise<void> {
  const data = buildAuditEvent(context, input);
  try {
    await tx.auditEvent.create({ data });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      throw error;
    throw new AuditError("audit_write_failed");
  }
}

export type AuditEventRow = {
  id: string;
  workspaceId: string | null;
  actorUserId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  subjectClientProfileId: string | null;
  result: string;
  reason: string | null;
  at: Date;
  ip: string | null;
  meta: unknown;
};

/**
 * Owner-scoped, bounded audit listing. `auditLog` reads are workspace-owner only
 * today: the collection guard already rejects `platform` scope, so platform-admin
 * access stays deferred until a platform path exists.
 */
export async function listAuditEvents(
  session: SessionLike,
  input: { workspaceId: string; limit?: number; cursor?: string },
  client: PrismaClient | PrismaLike = prisma,
): Promise<{ items: AuditEventRow[]; nextCursor: string | null }> {
  const ctx = await authorizeCollection(
    session,
    { resource: "auditLog", action: "read", workspaceId: input.workspaceId },
    createPrismaAuthorizationRepo(client),
  );
  // Owner-only matrix cell; fail closed on any other resolved scope.
  if (ctx.grantedScope !== "workspace")
    throw new AccessDeniedError("role_denied", "auditLog", "read");
  const take = normalizeLimit(input.limit);
  const where: Prisma.AuditEventWhereInput = {
    // S1-F2B: workspace listings are structurally scope-locked — account-owned
    // security events can never enter a tenant's audit listing.
    scope: "WORKSPACE",
    workspaceId: input.workspaceId,
  };
  if (input.cursor) where.id = { gt: input.cursor };
  const rows = await client.auditEvent.findMany({
    where,
    orderBy: { id: "asc" },
    take: take + 1,
  });
  const items = rows.slice(0, take);
  const nextCursor =
    rows.length > take ? (items[items.length - 1]?.id ?? null) : null;
  return { items, nextCursor };
}

// --- S1-F2B account-scoped security audit ------------------------------------
//
// Account events (password-reset activity today) belong to a user, not a
// workspace — `AuditEvent.workspaceId` stays null for them and the database
// CHECKs enforce the ownership shape. The account writer is a separate closed
// path: it does NOT weaken the workspace writer's context requirements, and it
// accepts only the reviewed action/resource sets above. A workspace is never
// fabricated for account-owned activity.

export type AccountAuditContext = {
  /** The account this event belongs to — required, maps to subjectUserId. */
  subjectUserId: string;
  /** Nullable: future unauthenticated reset requests have no actor. */
  actorUserId?: string | null;
  actorRole?: MemberRole | null;
};

/**
 * S1-F2D repair: account audit input is a discriminated union. `resetStage`
 * metadata is valid ONLY on `PASSWORD_RESET`/`access_token` — the user
 * resource accepts no metadata. Runtime enforcement lives in
 * `buildAccountAuditEvent` for callers bypassing TypeScript.
 */
export type AccountAuditEventInput =
  | {
      action: "PASSWORD_RESET";
      resourceType: "access_token";
      resourceId?: string | null;
      /** Account-scope metadata — a DIFFERENT closed set than workspace
       * events; valid only on the access_token resource. */
      meta?: AccountAuditMeta;
    }
  | {
      action: "PASSWORD_RESET";
      resourceType: "user";
      resourceId?: string | null;
      meta?: undefined;
    };

/**
 * Build an ACCOUNT-scoped audit row. Fails closed on any action/resource
 * outside the account allowlists or a missing/empty subject; metadata goes
 * through the same forbidden-shape allowlist as workspace events.
 */
export function buildAccountAuditEvent(
  context: AccountAuditContext,
  input: AccountAuditEventInput,
): Prisma.AuditEventUncheckedCreateInput {
  // Read every consumed field EXACTLY ONCE — getter/proxy traps and
  // mid-construction mutation cannot split validation from construction.
  let subjectUserId: unknown;
  let actorUserId: unknown;
  let actorRole: unknown;
  let action: unknown;
  let resourceType: unknown;
  let resourceId: unknown;
  let metaIn: unknown;
  try {
    subjectUserId = context.subjectUserId;
    actorUserId = context.actorUserId;
    actorRole = context.actorRole;
    action = input.action;
    resourceType = input.resourceType;
    resourceId = input.resourceId;
    metaIn = input.meta;
  } catch {
    throw new AuditError("invalid_input");
  }
  if (
    typeof subjectUserId !== "string" ||
    subjectUserId.length === 0 ||
    (actorUserId != null && typeof actorUserId !== "string") ||
    (actorRole != null &&
      !Object.values(MemberRole).includes(actorRole as MemberRole)) ||
    (resourceId != null && typeof resourceId !== "string")
  )
    throw new AuditError("invalid_input");
  if (
    !(ACCOUNT_AUDIT_ACTIONS as readonly string[]).includes(action as string) ||
    !(ACCOUNT_AUDIT_RESOURCES as readonly string[]).includes(
      resourceType as string,
    )
  )
    throw new AuditError("audit_metadata_forbidden");
  // `resetStage` (the only account meta) is valid ONLY on the exact
  // PASSWORD_RESET/access_token pair — decided from captured values.
  if (
    metaIn !== undefined &&
    !(action === "PASSWORD_RESET" && resourceType === "access_token")
  )
    throw new AuditError("audit_metadata_forbidden");
  const meta = sanitizeAccountAuditMeta(metaIn as AccountAuditMeta);
  return {
    scope: "ACCOUNT",
    workspaceId: null,
    subjectUserId,
    actorUserId: (actorUserId ?? null) as string | null,
    actorRole: (actorRole ?? null) as MemberRole | null,
    // Validated by the allowlists above — safe to assert the enums.
    action: action as (typeof ACCOUNT_AUDIT_ACTIONS)[number],
    resourceType: resourceType as (typeof ACCOUNT_AUDIT_RESOURCES)[number],
    resourceId: (resourceId ?? null) as string | null,
    result: "ALLOW",
    reason: null,
    ip: null,
    ...(meta === undefined ? {} : { meta }),
  };
}

/**
 * Write an account-scoped audit event inside the caller's transaction.
 * Transaction-client only — a failed write rolls the business mutation back
 * with it, exactly like the workspace writer.
 */
export async function writeAccountAuditEvent(
  tx: Prisma.TransactionClient,
  input: AccountAuditContext & AccountAuditEventInput,
): Promise<void> {
  const data = buildAccountAuditEvent(input, input);
  try {
    await tx.auditEvent.create({ data });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      throw error;
    throw new AuditError("audit_write_failed");
  }
}

export type AccountAuditEventRow = {
  id: string;
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  result: string;
  at: Date;
};

/**
 * Internal bounded account-event listing — NOT a user-facing security log and
 * NOT authorization. Subject-scoped by exact `subjectUserId` and hard-locked
 * to `scope: ACCOUNT`; default 25 / max 100 via the shared limit normalizer;
 * stable id cursor, deterministic ordering, minimal fields.
 */
export async function listAccountAuditEvents(
  input: { subjectUserId: string; limit?: number; cursor?: string },
  client: PrismaClient | PrismaLike = prisma,
): Promise<{ items: AccountAuditEventRow[]; nextCursor: string | null }> {
  if (
    typeof input.subjectUserId !== "string" ||
    input.subjectUserId.length === 0
  )
    throw new AuditError("invalid_input");
  const take = normalizeLimit(input.limit);
  const where: Prisma.AuditEventWhereInput = {
    scope: "ACCOUNT",
    subjectUserId: input.subjectUserId,
  };
  if (input.cursor) where.id = { gt: input.cursor };
  const rows = await client.auditEvent.findMany({
    where,
    orderBy: { id: "asc" },
    take: take + 1,
    select: {
      id: true,
      actorUserId: true,
      action: true,
      resourceType: true,
      resourceId: true,
      result: true,
      at: true,
    },
  });
  const items = rows.slice(0, take);
  const nextCursor =
    rows.length > take ? (items[items.length - 1]?.id ?? null) : null;
  return { items, nextCursor };
}
