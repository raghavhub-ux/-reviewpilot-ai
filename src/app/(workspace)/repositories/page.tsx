"use client";
import { useState } from "react";
import Link from "next/link";
import { Folder, FileCode2, GitPullRequest } from "lucide-react";
import { Heading } from "@/components/workspace/common";
import {
  useGithub,
  useAction,
  github,
} from "@/components/workspace/github-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Repository } from "@/lib/pulls";
export default function Repositories() {
  const { data, refresh, placeholder } = useGithub<{
    repos: Repository[];
    linked: boolean;
    slug?: string;
  }>({ action: "repositories" });
  const [name, setName] = useState(""),
    [selected, select] = useState(0);
  const { run, busy, feedback } = useAction();
  return (
    <>
      <Heading
        title="Repositories"
        description="Connect your personal GitHub repositories and choose which changes Gemini reviews."
      >
        {data?.slug && (
          <Button asChild variant="outline">
            <a
              target="_blank"
              rel="noreferrer"
              href={
                "https://github.com/apps/" + data.slug + "/installations/new"
              }
            >
              Install GitHub App ↗
            </a>
          </Button>
        )}
      </Heading>
      {feedback}
      {!data ? (
        placeholder
      ) : (
        <>
          <form
            className="panel p-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await github({ action: "connect", name: name.trim() });
                setName("");
                refresh();
                return "Repository connected.";
              });
            }}
          >
            <p className="font-medium">Connect a repository</p>
            <p className="muted">
              {data.linked
                ? "Install the App on selected repositories first. Use the full name shown on GitHub."
                : "Sign in with GitHub to verify ownership before connecting."}
            </p>
            <div className="flex flex-wrap gap-2">
              <Input
                aria-label="Repository name"
                className="max-w-sm"
                placeholder="owner/repository"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <Button disabled={!data.linked || busy || !name.trim()}>
                Connect
              </Button>
            </div>
          </form>
          {!data.repos.length && (
            <p className="muted">No repositories connected yet.</p>
          )}
          {data.repos.map((r) => (
            <section key={r.id} className="panel p-5 space-y-4">
              <div className="flex flex-wrap gap-3 items-center">
                <h2 className="font-semibold break-all mr-auto">
                  {r.full_name}
                </h2>
                <Button asChild variant="outline">
                  <Link href={"/pull-requests?repo=" + r.id}>
                    <GitPullRequest /> Pull requests
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => select(selected === r.id ? 0 : r.id)}
                >
                  {selected === r.id ? "Hide files" : "Browse files"}
                </Button>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={r.automatic}
                  disabled={busy}
                  onChange={() =>
                    run(async () => {
                      await github({
                        action: "automation",
                        repo: r.id,
                        enabled: !r.automatic,
                      });
                      refresh();
                      return r.automatic
                        ? "Automation disabled."
                        : "Automatic reviews enabled.";
                    })
                  }
                />
                Automatically review new commits
              </label>
              <p className="muted">
                Eligible patches, including fork contributions, go to Gemini and
                may consume quota. Reviews stay private until you publish.
              </p>
              {selected === r.id && <Browser repo={r.id} />}
            </section>
          ))}
        </>
      )}
    </>
  );
}
function Browser({ repo }: { repo: number }) {
  const [path, set] = useState("");
  const { data, placeholder } = useGithub<{
    entries: { type: string; path: string }[];
  }>({ action: "browse", repo, path });
  return (
    <div className="border-t pt-3">
      <p className="text-sm font-mono break-all">/{path}</p>
      {path && (
        <Button
          variant="ghost"
          onClick={() => set(path.split("/").slice(0, -1).join("/"))}
        >
          ↑ Parent folder
        </Button>
      )}
      {!data ? (
        placeholder
      ) : (
        <div className="max-h-80 overflow-auto divide-y">
          {!data.entries?.length && (
            <p className="muted">No importable entries.</p>
          )}
          {data.entries?.map((f) =>
            f.type === "dir" ? (
              <button
                className="flex gap-2 text-sm items-center w-full hover:bg-muted p-2"
                key={f.path}
                onClick={() => set(f.path)}
              >
                <Folder size={16} />
                {f.path.split("/").pop()}
              </button>
            ) : (
              <Link
                key={f.path}
                className="flex gap-2 items-center text-sm hover:bg-muted p-2"
                href={
                  "/editor?" +
                  new URLSearchParams({ github: String(repo), path: f.path })
                }
              >
                <FileCode2 size={16} />
                {f.path.split("/").pop()}
                <span className="ml-auto text-primary">Import</span>
              </Link>
            ),
          )}
        </div>
      )}
    </div>
  );
}
