import "server-only";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";

// Short-lived Day 4 OAuth access for the read-only browser. The browser only
// receives an opaque handle. A cold start requires reconnecting with GitHub.
type Grant = { user: string; token: string; expires: number };
const runtime = globalThis as typeof globalThis & {
  reviewPilotGrants?: Map<string, Grant>;
};
const grants = (runtime.reviewPilotGrants ??= new Map<string, Grant>());
const cookie = "rp-github";
export async function rememberGitHub(
  user: string,
  token: string,
  secure: boolean,
) {
  const jar = await cookies();
  const now = Date.now();
  for (const [key, grant] of grants)
    if (grant.expires <= now || grant.user === user) grants.delete(key);
  if (grants.size >= 1000) grants.delete(grants.keys().next().value!);
  const key = randomUUID();
  grants.set(key, { user, token, expires: now + 3600000 });
  jar.set(cookie, key, {
    path: "/api/github",
    httpOnly: true,
    sameSite: "lax",
    secure,
    maxAge: 3600,
  });
}
export async function githubGrant(user: string) {
  const key = (await cookies()).get(cookie)?.value;
  if (!key) return;
  const grant = grants.get(key);
  if (grant?.user === user && grant.expires > Date.now()) return grant.token;
}

export async function forgetGitHub() {
  const jar = await cookies();
  const key = jar.get(cookie)?.value;
  if (key) grants.delete(key);
  jar.set(cookie, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/api/github",
    maxAge: 0,
  });
}
