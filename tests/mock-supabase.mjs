// Local Playwright fixture only. No production route imports this server.
import { createServer } from "node:http";
const user = {
  id: "50196622-4a5e-4bbc-a34f-21e50c702d9f",
  email: "review@example.org",
  aud: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: new Date().toISOString(),
};
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const access = [
  encode({ alg: "HS256", typ: "JWT" }),
  encode({
    sub: user.id,
    exp: Math.floor(Date.now() / 1000) + 3600,
    role: "authenticated",
  }),
  "dGVzdA",
].join(".");
let name = "Test user",
  preferences = { language: "typescript", wrap: true, dark: true };
const server = createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "http://127.0.0.1:3200");
  res.setHeader(
    "Access-Control-Allow-Headers",
    req.headers["access-control-request-headers"] || "*",
  );
  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET,POST,PUT,DELETE,PATCH,OPTIONS",
  );
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  const send = (value, status = 200) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  };
  const path = new URL(req.url, "http://localhost").pathname;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  if (path === "/") return send({});
  if (path === "/auth/v1/signup") return send(user);
  if (path === "/auth/v1/recover") return send({});
  if (path === "/auth/v1/token") {
    if (body.password !== "test-only" && body.auth_code !== "mock-code")
      return send({ message: "Bad login" }, 400);
    return send({
      ...(body.auth_code
        ? {
            provider_token: "discard-fixture",
            provider_refresh_token: "discard-fixture",
          }
        : {}),
      access_token: access,
      refresh_token: "mock-refresh",
      token_type: "bearer",
      expires_in: 3600,
      user,
    });
  }
  if (req.headers.authorization !== "Bearer " + access)
    return send({ message: "Denied" }, 401);
  if (path === "/auth/v1/user") return send(user);
  if (path === "/auth/v1/logout" || path.endsWith("/rpc/ensure_workspace"))
    return send(null);
  if (path.endsWith("/profiles")) {
    if (body.display_name) name = body.display_name;
    return send({ display_name: name, user_id: user.id });
  }
  if (path.endsWith("/user_preferences")) {
    preferences = { ...preferences, ...body };
    return send(preferences);
  }
  if (path.endsWith("/pr_reviews") || path.endsWith("/code_reviews"))
    return send([]);
  send({}, 404);
});
server.listen(3201, "127.0.0.1");
// Release port 3201 when Playwright, Ctrl+C or a closing Windows console stops the run.
// Without this an interrupted run can leave the fixture bound and the next run fails.
let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  server.closeAllConnections();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"])
  process.on(signal, stop);
