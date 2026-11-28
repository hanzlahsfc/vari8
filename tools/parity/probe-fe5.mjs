// Temp fe5 selector-repair driver: boots `next start` on a private port, fronts it with the disposable
// loopback TLS proxy (same shape as run.mjs), upserts the dev user, signs in, then runs captureAll.
// PARITY_SHOTS=a,b narrows the shot set. Usage: DATABASE_URL=... node tools/parity/probe-fe5.mjs
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createLocalTlsProxy } from "../local-tls-proxy.mjs";
import { captureAll } from "./capture.mjs";
import { browserCookies, httpsRequest } from "./local-https.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const NEXT_BIN = path.join(ROOT, "node_modules/next/dist/bin/next");
const HTTPS_PORT = Number(process.env.PROBE_PORT ?? 3300);
const BACKEND_PORT = HTTPS_PORT + 1;
const baseUrl = `https://127.0.0.1:${HTTPS_PORT}`;
const OUT = path.join(HERE, "out", "probe");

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
const ok = async () => (await httpsRequest(`http://127.0.0.1:${BACKEND_PORT}/login`, {})).status > 0;
const t0 = Date.now();
for (;;) {
  if (server.exitCode !== null) throw new Error("server exited");
  try {
    if (await ok()) break;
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
await mkdir(OUT, { recursive: true });
const m = await captureAll({
  baseUrl,
  outDir: OUT,
  cookies,
  checkUrl: async (url) => (await httpsRequest(url, { ca })).status < 500,
  ignoreHTTPSErrors: true,
  demoQuery: true,
});
console.log(`screens=${m.screens.length} failures=${m.failures.length} retried=${m.retried}`);
for (const f of m.failures) console.log(`FAIL ${f.id}: ${f.error}`);
server.kill("SIGTERM");
process.exit(m.failures.length ? 1 : 0);
