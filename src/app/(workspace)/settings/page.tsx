"use client";
import { browser } from "@/lib/supabase/browser";
import { useState } from "react";
import { useTheme } from "next-themes";
import { Heading } from "@/components/workspace/common";
import { useDemo } from "@/demo/provider";
import { languages, type Language } from "@/lib/models";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export default function Settings() {
  const { data, update, reset, userId, email, accountTheme } = useDemo();
  const { resolvedTheme, setTheme } = useTheme();
  const [name, setName] = useState(data.name);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(patch: Partial<typeof data>) {
    setBusy(true);
    setNotice("");
    try {
      if (userId) {
        const result =
          patch.name !== undefined
            ? await browser()
                .from("profiles")
                .update({ display_name: patch.name })
                .eq("user_id", userId)
                .select("user_id")
                .single()
            : await browser()
                .from("user_preferences")
                .update(patch)
                .eq("user_id", userId)
                .select("user_id")
                .single();
        if (result.error) throw result.error;
      }
      update(patch);
      setNotice(userId ? "Changes saved." : "Saved in this tab.");
    } catch {
      setNotice("Save failed. Please retry.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Heading
        title="Settings"
        description="Customize your workspace and editor."
      />
      <div className="max-w-3xl space-y-5">
        <section className="panel p-5 sm:p-6">
          <h2 className="font-semibold mb-5">Profile</h2>
          {email && <p className="muted mb-4 break-all">{email}</p>}
          <form
            className="flex items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void save({ name: name.trim() });
              setName(name.trim());
            }}
          >
            <label className="grid min-w-0 flex-1 text-sm gap-2">
              Display name
              <Input
                required
                maxLength={48}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setNotice("");
                }}
              />
            </label>
            <Button disabled={busy || !name.trim()}>Save</Button>
          </form>
        </section>
        <section className="panel px-5 sm:px-6 divide-y">
          <h2 className="font-semibold py-5">Preferences</h2>
          <label className="flex items-center justify-between py-5 text-sm">
            Dark mode
            <Switch
              checked={accountTheme?.dark ?? resolvedTheme === "dark"}
              aria-disabled={accountTheme?.saving || undefined}
              onCheckedChange={(on) => {
                setNotice("");
                if (accountTheme) {
                  accountTheme.setDark(on);
                } else {
                  setTheme(on ? "dark" : "light");
                  setNotice("Saved in this tab.");
                }
              }}
            />
          </label>
          <label className="flex gap-4 items-center justify-between py-5 text-sm">
            Default language
            <select
              className="control"
              value={data.language}
              disabled={busy}
              onChange={(e) => save({ language: e.target.value as Language })}
            >
              {Object.keys(languages).map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between py-5 text-sm">
            Wrap long lines in editor
            <Switch
              checked={data.wrap}
              disabled={busy}
              onCheckedChange={(wrap) => save({ wrap })}
            />
          </label>
        </section>
        {!userId && (
          <section className="panel p-5 sm:p-6">
            <h2 className="font-semibold">Tab storage</h2>
            <p className="muted my-3">
              Clear local changes in this tab and restore the sample workspace.
              The color theme is preserved.
            </p>
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline" className="text-destructive">
                  Reset workspace
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogTitle>Reset this workspace?</DialogTitle>
                <DialogDescription>
                  This clears your reviews, repositories, profile, and editor
                  preferences in this tab. This cannot be undone.
                </DialogDescription>
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="outline">Cancel</Button>
                  </DialogClose>
                  <DialogClose asChild>
                    <Button
                      variant="destructive"
                      onClick={() => {
                        reset();
                        setName("Alex Morgan");
                        setNotice("Workspace restored.");
                      }}
                    >
                      Reset workspace
                    </Button>
                  </DialogClose>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </section>
        )}
        <p role="status" className="text-primary text-sm">
          {notice}
        </p>
      </div>
    </>
  );
}
