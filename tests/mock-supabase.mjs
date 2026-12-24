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
const reviewOwner = {
  ...user,
  id: "63f47cbb-8ada-4613-8c64-e0a7016deb09",
  email: "owner@example.org",
};
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const accounts = [user, reviewOwner].map((identity) => ({
  identity,
  access: [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({
      sub: identity.id,
      exp: Math.floor(Date.now() / 1000) + 3600,
      role: "authenticated",
    }),
    "dGVzdA",
  ].join("."),
  name: "Test user",
  preferences: { language: "typescript", wrap: true, dark: true },
}));
const savedReview = {
  id: "31e2899e-59fa-42db-8ca3-a9153c7ecca8",
  user_id: reviewOwner.id,
  filename: "owner-only.py",
  language: "python",
  created_at: new Date().toISOString(),
  original_code: "count = 1",
  improved_code: "count = 2",
  score: 90,
  model: "gemini-test",
  summary: "Saved review for the owner",
  time_complexity: null,
  space_complexity: null,
  review_findings: [],
};
createServer(async (req, res) => {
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
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = raw ? JSON.parse(raw) : {};
  if (path === "/") return send({});
  if (path === "/auth/v1/signup") return send(user);
  if (path === "/auth/v1/recover") return send({});
  if (path === "/auth/v1/token") {
    const account =
      body.auth_code === "mock-code"
        ? accounts[0]
        : accounts.find(
            ({ identity }) =>
              identity.email === body.email && body.password === "test-only",
          );
    if (!account)
      return send({ code: "invalid_credentials", message: "Bad login" }, 400);
    return send({
      ...(body.auth_code
        ? {
            provider_token: "discard-fixture",
            provider_refresh_token: "discard-fixture",
          }
        : {}),
      access_token: account.access,
      refresh_token: "mock-refresh",
      token_type: "bearer",
      expires_in: 3600,
      user: account.identity,
    });
  }
  const account = accounts.find(
    ({ access }) => req.headers.authorization === "Bearer " + access,
  );
  if (!account) return send({ message: "Denied" }, 401);
  if (path === "/auth/v1/user") return send(account.identity);
  if (path === "/auth/v1/logout" || path.endsWith("/rpc/ensure_workspace"))
    return send(null);
  if (path.endsWith("/profiles")) {
    if (body.display_name) account.name = body.display_name;
    return send({ display_name: account.name, user_id: account.identity.id });
  }
  if (path.endsWith("/user_preferences")) {
    Object.assign(account.preferences, body);
    return send(account.preferences);
  }
  if (path.endsWith("/pr_reviews")) return send([]);
  if (path.endsWith("/code_reviews")) {
    const owner = url.searchParams.get("user_id");
    return send(
      account.identity.id === savedReview.user_id &&
        (!owner || owner === "eq." + savedReview.user_id) &&
        Number(url.searchParams.get("offset")) === 0
        ? [savedReview]
        : [],
    );
  }
  send({}, 404);
}).listen(3201, "127.0.0.1");
