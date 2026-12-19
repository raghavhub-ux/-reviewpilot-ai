"use client";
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
  const { data, update, reset } = useDemo();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState(data.name);
  const [notice, setNotice] = useState("");
  return (
    <>
      <Heading
        title="Settings"
        description="Customize your workspace and editor."
      />
      <div className="max-w-3xl space-y-5">
        <section className="panel p-5 sm:p-6">
          <h2 className="font-semibold mb-5">Profile</h2>
          <form
            className="flex items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              update({ name: name.trim() });
              setName(name.trim());
              setNotice("Profile saved in this tab.");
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
            <Button disabled={!name.trim()}>Save</Button>
          </form>
        </section>
        <section className="panel px-5 sm:px-6 divide-y">
          <h2 className="font-semibold py-5">Preferences</h2>
          <label className="flex items-center justify-between py-5 text-sm">
            Dark mode
            <Switch
              checked={theme === "dark"}
              onCheckedChange={(on) => setTheme(on ? "dark" : "light")}
            />
          </label>
          <label className="flex gap-4 items-center justify-between py-5 text-sm">
            Default language
            <select
              className="control"
              value={data.language}
              onChange={(e) => update({ language: e.target.value as Language })}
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
              onCheckedChange={(wrap) => update({ wrap })}
            />
          </label>
        </section>
        <section className="panel p-5 sm:p-6">
          <h2 className="font-semibold">Tab storage</h2>
          <p className="muted my-3">
            Clear all Gemini and demo reviews and restore the sample workspace.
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
        <p role="status" className="text-primary text-sm">
          {notice}
        </p>
      </div>
    </>
  );
}
