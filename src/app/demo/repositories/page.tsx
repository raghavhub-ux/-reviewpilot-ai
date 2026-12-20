"use client";
import Link from "next/link";
import { useState } from "react";
import { Plus, FolderGit2, Trash2, CodeXml } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogTitle,
  DialogDescription,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Heading } from "@/components/workspace/common";
import { languages, type Language } from "@/lib/models";
import { useDemo } from "@/demo/provider";

export default function Repositories() {
  const { data, update } = useDemo();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<Language>(data.language);
  const [query, setQuery] = useState("");
  const duplicate = data.repositories.some(
    (r) => r.name.toLowerCase() === name.toLowerCase(),
  );
  const filtered = data.repositories.filter((r) =>
    r.name.toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <Heading
        title="Repositories"
        description="Manage mock repositories and choose which appear in Pull requests."
      >
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus />
              Add repository
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Add demo repository</DialogTitle>
            <DialogDescription>
              Creates a local entry with a sample file. No connection to GitHub
              is made.
            </DialogDescription>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (duplicate) return;
                update({
                  repositories: [
                    { name, language, enabled: true },
                    ...data.repositories,
                  ],
                });
                setName("");
                setOpen(false);
              }}
            >
              <label className="grid gap-2 text-sm">
                Repository name
                <Input
                  required
                  placeholder="owner/project"
                  maxLength={80}
                  title="Use owner/project format"
                  pattern="[a-zA-Z0-9_\-]+/[a-zA-Z0-9_.\-]+"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              {duplicate && (
                <p className="text-destructive text-sm">
                  This repository already exists.
                </p>
              )}
              <label className="grid gap-2 text-sm">
                Primary language
                <select
                  className="control"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as Language)}
                >
                  {Object.keys(languages).map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </label>
              <Button disabled={duplicate}>Add to workspace</Button>
            </form>
          </DialogContent>
        </Dialog>
      </Heading>
      <Input
        aria-label="Search repositories"
        placeholder="Search repositories"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="max-w-sm"
      />
      <div className="grid md:grid-cols-2 2xl:grid-cols-3 gap-4">
        {filtered.map((repo) => {
          const { name, language, enabled } = repo;
          const count = data.reports.filter((r) => r.repo === name).length;
          return (
            <section key={name} className="panel p-5 min-w-0">
              <div className="flex gap-3 items-center">
                <FolderGit2 size={21} className="text-primary shrink-0" />
                <h2 className="font-semibold truncate" title={name}>
                  {name}
                </h2>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="ml-auto"
                  aria-label={"Remove " + name}
                  onClick={() => {
                    if (
                      confirm(
                        "Remove " +
                          name +
                          " from this demo? Past reviews will remain.",
                      )
                    )
                      update({
                        repositories: data.repositories.filter(
                          (r) => r.name !== name,
                        ),
                      });
                  }}
                >
                  <Trash2 />
                </Button>
              </div>
              <p className="muted my-4">
                {language} · {count} {count === 1 ? "review" : "reviews"}
              </p>
              <div className="flex items-center flex-wrap justify-between gap-3 border-t pt-4">
                <label className="flex gap-2 items-center text-sm">
                  <Switch
                    checked={enabled}
                    aria-label={"Track " + name}
                    onCheckedChange={(enabled) =>
                      update({
                        repositories: data.repositories.map((r) =>
                          r.name === name ? { ...r, enabled } : r,
                        ),
                      })
                    }
                  />
                  {enabled ? "Tracking" : "Paused"}
                </label>
                <Button variant="outline" asChild size="sm">
                  <Link href={"/demo/editor?repo=" + encodeURIComponent(name)}>
                    <CodeXml />
                    Review sample
                  </Link>
                </Button>
              </div>
            </section>
          );
        })}
        {!filtered.length && <p className="muted">No matching repositories.</p>}
      </div>
    </>
  );
}
