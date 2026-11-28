// Temp fe5 DOM inspector: same boot as probe-fe5.mjs, then walks a click path and dumps visible
// clickable/text candidates so recipes can be re-labelled against the real UI.
// Usage: DATABASE_URL=... node tools/parity/domprobe.mjs '<json spec>'
// spec: {"vp":"1440"|"390", "steps":["click",...], "dump":"candidates"|"text", "hash"?:string, "query"?:object}
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createLocalTlsProxy } from "../local-tls-proxy.mjs";
import { browserCookies, httpsRequest } from "./local-https.mjs";
import { VIEWPORTS, FIXED_NOW, TIMEZONE, settle, STORAGE_SEED } from "./capture.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const NEXT_BIN = path.join(ROOT, "node_modules/next/dist/bin/next");
const HTTPS_PORT = Number(process.env.PROBE_PORT ?? 3300);
const BACKEND_PORT = HTTPS_PORT + 1;
const baseUrl = `https://127.0.0.1:${HTTPS_PORT}`;
const spec = JSON.parse(process.argv[2] ?? "{}");

const email = "owner@vari8.test";
const password = `Parity${randomBytes(12).toString("hex")}7`;
const env = {
  ...process.env,
  BETTER_AUTH_URL: baseUrl,
  AUTH_URL: baseUrl,
  BETTER_AUTH_SECRET:
    process.env.BETTER_AUTH_SECRET ?? "probe-only-secret-not-for-production-000",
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
  stdio: ["ignore", "ignore", "inherit"],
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

const runs = spec.runs ?? [spec];
const browser = await chromium.launch();
for (const spec of runs) {
console.log(`\n##### RUN ${spec.name ?? "?"} vp=${spec.vp ?? "1440"}`);
const ctx = await browser.newContext({
  viewport: VIEWPORTS[spec.vp ?? "1440"],
  timezoneId: TIMEZONE,
  locale: "en-US",
  colorScheme: "light",
  reducedMotion: "reduce",
  ignoreHTTPSErrors: true,
  ...(spec.captureLike
    ? { deviceScaleFactor: 1, serviceWorkers: "block" }
    : {}),
});
await ctx.addCookies(cookies);
const page = await ctx.newPage();
if (spec.captureLike) await page.clock.setFixedTime(new Date(FIXED_NOW));
await page.addInitScript(
  ([now, clearLs]) => {
    if (clearLs) localStorage.clear();
    const fixed = new Date(now).getTime();
    const Real = Date;
    // @ts-ignore
    class FakeDate extends Real {
      constructor(...a) {
        if (a.length === 0) super(fixed);
        else super(...a);
      }
      static now() {
        return fixed;
      }
    }
    // @ts-ignore
    window.Date = FakeDate;
  },
  [FIXED_NOW, Boolean(spec.captureLike)],
);
const q = spec.query ? "?" + new URLSearchParams(spec.query).toString() : "";
await page.goto(`${baseUrl}${spec.route ?? "/coach"}${q}${spec.hash ?? ""}`);
await settle(page);

const click = async (step) => {
  const label = typeof step === "string" ? step : step.click;
  const scope = typeof step === "object" ? step.scope ?? null : null;
  const containing = typeof step === "object" ? step.containing ?? null : null;
  const r = await page.evaluate(({ target, scope, containing }) => {
    const norm = (s) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();
    const want = norm(target);
    const txt = (el) => norm(el.innerText ?? el.textContent);
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const cs = getComputedStyle(el);
      return cs.visibility !== "hidden" && cs.display !== "none";
    };
    const dialogs = [...document.querySelectorAll("dialog[open]")];
    const root = dialogs.length ? dialogs[dialogs.length - 1] : document.body;
    const els = [...root.querySelectorAll("*")].filter(visible);
    const innermost = (l) => l.filter((el) => !l.some((o) => o !== el && el.contains(o)));
    const labelled = (el) =>
      norm(el.getAttribute("aria-label")) === want ||
      norm(el.getAttribute("title")) === want;
    let pool = innermost(els.filter((el) => txt(el) === want || labelled(el)));
    if (!pool.length) pool = innermost(els.filter((el) => txt(el).includes(want)));
    if (scope) {
      pool = pool.filter((el) => {
        const host = el.closest(scope);
        return host && (!containing || norm(host.innerText).includes(norm(containing)));
      });
    }
    if (pool.length !== 1) return { error: `${pool.length} matches for "${target}"` };
    pool[0].scrollIntoView({ block: "center", inline: "center" });
    const b = pool[0].getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2, seen: txt(pool[0]).slice(0, 80) };
  }, { target: label, scope, containing });
  if (r.error) {
    console.log(`CLICK FAIL ${label}: ${r.error}`);
    return false;
  }
  await page.mouse.click(r.x, r.y);
  await settle(page);
  console.log(`clicked "${label}" -> ${r.seen}`);
  return true;
};

for (const s of spec.steps ?? []) {
  if (!(await click(s))) break;
}

const mode = spec.dump ?? "candidates";
const out = await page.evaluate((mode) => {
  const norm = (s) => (s || "").replace(/\s+/g, " ").trim();
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none";
  };
  const dialogs = [...document.querySelectorAll("dialog[open]")];
  const root = dialogs.length ? dialogs[dialogs.length - 1] : document.body;
  if (mode === "text") return norm(root.innerText).slice(0, 6000);
  if (mode === "state") {
    const lbl = (el) =>
      (el.innerText || el.getAttribute("aria-label") || el.getAttribute("title") || "")
        .replace(/\s+/g, " ")
        .trim();
    return [
      ...document.querySelectorAll(
        '[data-active="true"], [data-state="active"], [aria-current], [aria-selected="true"], [aria-pressed="true"], dialog[open], details[open] > summary, [data-page]',
      ),
    ]
      .map((el) => el.getAttribute("aria-label") || lbl(el))
      .filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i)
      .join("\n");
  }
  const els = [...root.querySelectorAll("button, a, [role=tab], [role=option], [role=menuitem], select, [aria-label], [title]")].filter(visible);
  return els
    .map((el) => {
      const t = norm(el.innerText).slice(0, 70);
      const al = el.getAttribute("aria-label");
      const ti = el.getAttribute("title");
      const cls = (el.className?.baseVal ?? el.className ?? "").toString().slice(0, 60);
      return `<${el.tagName.toLowerCase()}${el.getAttribute("role") ? ` role=${el.getAttribute("role")}` : ""}> "${t}"${al ? ` [aria=${al}]` : ""}${ti ? ` [title=${ti}]` : ""} .${cls}`;
    })
    .filter((v, i, a) => a.indexOf(v) === i)
    .join("\n");
}, mode);
console.log("=== URL:", page.url());
console.log(out);
await ctx.close();
}
await browser.close();
server.kill("SIGTERM");
process.exit(0);
