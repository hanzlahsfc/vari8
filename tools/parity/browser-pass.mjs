// w2-fe5 real-browser pass: boots `next start` on a private port, fronts it with the disposable
// loopback TLS proxy (same shape as run.mjs), upserts the dev user, signs in, then drives named
// surfaces through their parity-contract clicks while collecting console errors, page errors and
// failed same-origin requests. Screenshots land in PASS_OUT (evidence dir), not tools/parity/out.
// Usage: DATABASE_URL=... PASS_OUT=... node tools/parity/browser-pass.mjs
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { createLocalTlsProxy } from "../local-tls-proxy.mjs";
import {
  CAPTURE_EXPECTATIONS,
  FIXED_NOW,
  INDEX_PATH,
  STEP_ALIASES,
  STEP_SCOPES,
  STORAGE_SEED,
  TIMEZONE,
  VIEWPORTS,
  clickByText,
  initScript,
  settle,
} from "./capture.mjs";
import { browserCookies, httpsRequest } from "./local-https.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const NEXT_BIN = path.join(ROOT, "node_modules/next/dist/bin/next");
const HTTPS_PORT = Number(process.env.PROBE_PORT ?? 3400);
const BACKEND_PORT = HTTPS_PORT + 1;
const baseUrl = `https://127.0.0.1:${HTTPS_PORT}`;
const OUT = process.env.PASS_OUT ?? path.join(HERE, "out", "browser-pass");

// Surfaces the fe5 card names, mapped onto the parity shot contracts so the pass walks the same
// repaired selectors the gate verified. `extra` clicks append after the contract clicks.
const SURFACES = [
  // 1440: coach
  { name: "coach-roster", vp: "1440", stem: "s01-roster" },
  { name: "coach-profile-plans", vp: "1440", stem: "s01-profile-plans" },
  {
    name: "coach-profile-timeline",
    vp: "1440",
    stem: "s01-profile-overview",
    extra: ["Timeline"],
  },
  { name: "coach-mealplan-editor", vp: "1440", stem: "s06-mealplan-editor" },
  {
    name: "coach-checkin-review-photos",
    vp: "1440",
    stem: "s03-checkin-review",
    // P-025-D6 / decision #103: tracker-context returns 403 not_available when no DailyEntry exists
    // for the submission date (none seeded for Emma's). The review renders the designed
    // "No tracker values recorded" state plus the surrounding-week demo table, graceful by design.
    tolerate: [/checkins\/submissions\/[^/]+\/tracker-context/],
  },
  { name: "coach-client-setup", vp: "1440", stem: "s05-client-setup" },
  { name: "coach-exercise-library", vp: "1440", stem: "s07-exercise-library" },
  { name: "coach-tracker-today", vp: "1440", stem: "s09-tracker-today" },
  { name: "coach-tracker-week", vp: "1440", stem: "s09-tracker-week" },
  { name: "coach-tracker-trends", vp: "1440", stem: "s09-tracker-trends" },
  // 390: client app. The standalone /client route is MobileApp (fixed 4-tab shell, no training);
  // the session-logger (RemoteTrainingLogbook) only mounts inside the ClientApp surface, which the
  // coach preview dialog renders via the same entry path as the s09 tracker shots, then Training.
  { name: "client-app-home", vp: "390", stem: "s11-client-preview" },
  {
    name: "client-session-logger",
    vp: "390",
    stem: "s09-tracker-today",
    clicks: [
      "More actions for Strength & balance",
      "Preview",
      "Client app",
      "Training",
    ],
  },
];

const email = "owner@vari8.test";
const password = `Parity${randomBytes(12).toString("hex")}7`;
const env = {
  ...process.env,
  BETTER_AUTH_URL: baseUrl,
  AUTH_URL: baseUrl,
  BETTER_AUTH_SECRET:
    process.env.BETTER_AUTH_SECRET ??
    "probe-only-secret-not-for-production-000",
  MEDIA_STORAGE_ADAPTER: "local",
  APP_ENV: process.env.APP_ENV ?? "development",
};
const up = spawnSync("npx", ["tsx", path.join(ROOT, "icm/05-build/tools/dev-user.ts")], {
  cwd: ROOT,
  env: { ...env, DEV_USER_EMAIL: email, DEV_USER_PASSWORD: password },
  encoding: "utf8",
});
if (up.status !== 0) throw new Error(`dev user upsert failed: ${up.stderr || up.stdout}`);

const server = spawn("node", [NEXT_BIN, "start", "-p", String(BACKEND_PORT), "-H", "127.0.0.1"], {
  cwd: ROOT,
  env,
  stdio: ["ignore", "inherit", "inherit"],
});
const proxy = await createLocalTlsProxy({ port: HTTPS_PORT, target: `http://127.0.0.1:${BACKEND_PORT}` });
const ca = proxy.cert;
const t0 = Date.now();
for (;;) {
  if (server.exitCode !== null) throw new Error("server exited");
  try {
    if ((await httpsRequest(`http://127.0.0.1:${BACKEND_PORT}/login`, {})).status > 0) break;
  } catch {}
  if (Date.now() - t0 > 120000) throw new Error("server never answered");
  await new Promise((r) => setTimeout(r, 800));
}
const res = await httpsRequest(`${baseUrl}/api/auth/sign-in/email`, {
  ca,
  method: "POST",
  headers: { "content-type": "application/json", origin: baseUrl },
  body: JSON.stringify({ email, password }),
});
if (res.status < 200 || res.status >= 300 || !res.setCookie?.length)
  throw new Error(`sign-in failed (HTTP ${res.status})`);
const cookies = browserCookies(res.setCookie, baseUrl);

const index = JSON.parse(await readFile(INDEX_PATH, "utf8"));
const shotByStem = new Map(
  index.shots.map((shot) => [shot.file.replace(/\.(png|webp)$/, ""), shot]),
);
const withDemo = (route) =>
  route.replace(/(#.*)?$/, (hash) => `${route.includes("?") ? "&" : "?"}demo${hash}`);

await mkdir(OUT, { recursive: true });
const browser = await chromium.launch();
const report = [];
let failures = 0;
try {
  for (const surface of SURFACES) {
    const shot = shotByStem.get(surface.stem);
    const contract = CAPTURE_EXPECTATIONS[surface.stem] ?? {};
    const route = withDemo(contract.route ?? shot.route);
    const clicks =
      surface.clicks ??
      [...(contract.clicks ?? shot.clicks), ...(surface.extra ?? [])];
    const ctx = await browser.newContext({
      viewport: VIEWPORTS[surface.vp],
      deviceScaleFactor: 1,
      timezoneId: TIMEZONE,
      locale: "en-US",
      colorScheme: "light",
      reducedMotion: "reduce",
      serviceWorkers: "block",
      ignoreHTTPSErrors: true,
    });
    if (cookies.length) await ctx.addCookies(cookies);
    await ctx.addInitScript(initScript(STORAGE_SEED));
    const page = await ctx.newPage();
    const consoleErrors = [];
    const pageErrors = [];
    const failedRequests = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const loc = msg.location()?.url;
        consoleErrors.push(`${msg.text()}${loc ? ` @ ${loc}` : ""}`);
      }
    });
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("requestfailed", (r) => {
      // RSC payloads aborted by the next in-app navigation are expected SPA churn, not failures.
      if (r.failure()?.errorText === "net::ERR_ABORTED" && r.url().includes("_rsc="))
        return;
      failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ""}`);
    });
    page.on("response", (r) => {
      if (r.url().startsWith(baseUrl) && r.status() >= 400)
        failedRequests.push(`${r.url()} HTTP ${r.status()}`);
    });
    let error = null;
    try {
      await page.clock.setFixedTime(new Date(FIXED_NOW));
      await page.goto(baseUrl + route, { waitUntil: "domcontentloaded", timeout: 120000 });
      await settle(page);
      for (const label of clicks) {
        await clickByText(page, STEP_ALIASES[surface.stem]?.[label] ?? label, {
          fallback: surface.vp === "390",
          scope: STEP_SCOPES[surface.stem]?.[label] ?? null,
        });
      }
      await page.evaluate(() => window.scrollTo(0, 0));
      await settle(page);
      // remote hydration lands after first paint, the same grace the capture retry gives
      await page.waitForTimeout(1500);
      await page.screenshot({
        path: path.join(OUT, `${surface.name}@${surface.vp}.png`),
        fullPage: true,
        animations: "disabled",
        caret: "hide",
      });
    } catch (e) {
      error = String(e?.message ?? e).split("\n")[0];
    }
    const tolerated = surface.tolerate ?? [];
    const badConsole = consoleErrors.filter(
      (e) => !tolerated.some((re) => re.test(e)),
    );
    const badRequests = failedRequests.filter(
      (e) => !tolerated.some((re) => re.test(e)),
    );
    const row = {
      surface: `${surface.name}@${surface.vp}`,
      status: error || pageErrors.length || badConsole.length ? "FAIL" : "PASS",
      error,
      pageErrors,
      consoleErrors,
      tolerated: tolerated.map(String),
      failedRequests,
      finalUrl: page.url(),
    };
    report.push(row);
    if (row.status === "FAIL") failures++;
    console.log(
      `${row.status} ${row.surface}${error ? ` :: ${error}` : ""}` +
        (pageErrors.length ? ` pageerror=${pageErrors[0]}` : "") +
        (badConsole.length ? ` console=${badConsole[0]}` : "") +
        (badRequests.length ? ` failedreq=${badRequests.length}` : ""),
    );
    await ctx.close().catch(() => {});
  }
} finally {
  await browser.close().catch(() => {});
}
await writeFile(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
console.log(`surfaces=${report.length} failures=${failures} out=${OUT}`);
server.kill("SIGTERM");
process.exit(failures ? 1 : 0);
