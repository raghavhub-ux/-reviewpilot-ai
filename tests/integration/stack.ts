import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import type { TestContext } from "node:test";

export async function start(t: TestContext) {
  const key = randomBytes(32).toString("hex");
  const env = {
    ...process.env,
    LOCAL_DB_PASSWORD: randomBytes(24).toString("hex"),
    LOCAL_JWT_SECRET: key,
  };
  const project = "rp-" + crypto.randomUUID();
  const compose = (args: string[], input?: string) =>
    execFileSync(
      "docker",
      [
        "compose",
        "-f",
        "tests/integration/compose.yml",
        "-p",
        project,
        ...args,
      ],
      { env, input, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] },
    ).trim();
  const sql = (input: string) =>
    compose(
      [
        "exec",
        "-T",
        "db",
        "psql",
        "-X",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
      ],
      input,
    );
  async function ready(name: string, port: number, route: string) {
    const url = "http://" + compose(["port", name, String(port)]);
    if (new URL(url).hostname !== "127.0.0.1")
      throw Error("Expected local service");
    for (let i = 0; i < 60; i++) {
      if (
        await fetch(url + route, {
          redirect: "error",
          signal: AbortSignal.timeout(1000),
        }).then(
          (r) => r.ok,
          () => false,
        )
      )
        return url;
      await delay(250);
    }
    throw Error(name + " did not become ready");
  }
  t.after(() => {
    compose(["down", "--volumes"]);
  });
  compose(["up", "--wait", "db"]);
  sql(readFileSync("tests/integration/init.sql", "utf8"));
  compose(["up", "-d", "auth"]);
  const auth = await ready("auth", 9999, "/health");
  for (const file of readdirSync("supabase/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    sql(readFileSync("supabase/migrations/" + file, "utf8"));
  }
  compose(["up", "-d", "rest"]);
  const rest = await ready("rest", 3000, "/");
  // Mint a short-lived local service token. User tokens come from Supabase Auth.
  const encode = (v: object) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const data =
    encode({ alg: "HS256", typ: "JWT" }) +
    "." +
    encode({ role: "service_role", exp: Math.floor(Date.now() / 1000) + 300 });
  process.env.SUPABASE_SERVICE_ROLE_KEY =
    data + "." + createHmac("sha256", key).update(data).digest("base64url");
  process.env.NEXT_PUBLIC_SUPABASE_URL = rest;
  // Route the Supabase client directly to Auth and PostgREST without a gateway.
  const realFetch = globalThis.fetch;
  return {
    sql,
    rest,
    localFetch(input: RequestInfo | URL, init?: RequestInit) {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== rest) throw Error("Unexpected outbound request");
      const base = url.pathname.startsWith("/auth/v1/") ? auth : rest;
      return realFetch(
        base + url.pathname.replace(/^\/(auth|rest)\/v1/, "") + url.search,
        { ...init, redirect: "error" },
      );
    },
  };
}
