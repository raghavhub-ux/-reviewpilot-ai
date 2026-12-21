"use client";
import Editor, { loader, DiffEditor } from "@monaco-editor/react";
import { useTheme } from "next-themes";
import type { Language } from "@/lib/models";
loader.config({
  paths: { vs: new URL("/monaco/vs", window.location.origin).href },
});
export default function Monaco({
  value,
  language,
  wrap,
  readOnly,
  onChange,
}: {
  value: string;
  language: Language;
  wrap: boolean;
  readOnly: boolean;
  onChange: (code: string) => void;
}) {
  const { forcedTheme, resolvedTheme } = useTheme();
  return (
    <Editor
      height="clamp(330px,55vh,720px)"
      value={value}
      onChange={(v) => onChange(v ?? "")}
      language={language}
      loading={<p role="status">Preparing code editor…</p>}
      beforeMount={(m) => {
        m.editor.defineTheme("pilot", {
          base: "vs-dark",
          inherit: true,
          rules: [],
          colors: {
            "editor.background": "#090e16",
            "editor.lineHighlightBackground": "#131c27",
          },
        });
        m.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
          noSemanticValidation: true,
        });
      }}
      theme={(forcedTheme ?? resolvedTheme) === "dark" ? "pilot" : "light"}
      options={{
        readOnly,
        links: false,
        ariaLabel: "Code to review",
        fontFamily: "var(--font-geist-mono),monospace",
        fontSize: 14,
        lineHeight: 24,
        wordWrap: wrap ? "on" : "off",
        padding: { top: 16 },
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 2,
        accessibilitySupport: "auto",
      }}
    />
  );
}

export function Comparison({
  original,
  improved,
  language,
}: {
  original: string;
  improved: string;
  language: Language;
}) {
  const { forcedTheme, resolvedTheme } = useTheme();
  return (
    <DiffEditor
      height="clamp(320px,52vh,670px)"
      keepCurrentOriginalModel
      keepCurrentModifiedModel
      loading={<p role="status">Preparing comparison…</p>}
      beforeMount={(monaco) => {
        monaco.editor.defineTheme("pilot-light-diff", {
          base: "vs",
          inherit: true,
          rules: [],
          colors: {
            "diffEditor.removedLineBackground": "#d73a491f",
            "diffEditor.removedTextBackground": "#d73a4929",
            "diffEditor.insertedLineBackground": "#1a8b5a16",
            "diffEditor.insertedTextBackground": "#1a8b5a24",
          },
        });
        monaco.editor.defineTheme("pilot-dark-diff", {
          base: "vs-dark",
          inherit: true,
          rules: [],
          colors: {
            "diffEditor.removedLineBackground": "#ad384b20",
            "diffEditor.removedTextBackground": "#ad384b28",
            "diffEditor.insertedLineBackground": "#42936814",
            "diffEditor.insertedTextBackground": "#4293681b",
          },
        });
      }}
      onMount={(editor, monaco) => {
        const ariaLabelOption = monaco.editor.EditorOption.ariaLabel;
        const panes = [
          [editor.getOriginalEditor(), "Original code"],
          [editor.getModifiedEditor(), "Improved code"],
        ] as const;
        for (const [pane, ariaLabel] of panes) {
          // Monaco resets the inner labels when it switches between inline and side-by-side.
          const subscription = pane.onDidChangeConfiguration((event) => {
            if (
              event.hasChanged(ariaLabelOption) &&
              pane.getOption(ariaLabelOption) !== ariaLabel
            ) {
              pane.updateOptions({ ariaLabel });
            }
          });
          pane.onDidDispose(() => subscription.dispose());
          pane.updateOptions({ ariaLabel });
        }
        // The React wrapper otherwise disposes the models before the diff widget.
        const pair = editor.getModel();
        editor.onDidDispose(() =>
          queueMicrotask(() => {
            pair?.original.dispose();
            pair?.modified.dispose();
          }),
        );
      }}
      original={original}
      modified={improved}
      language={language}
      theme={
        (forcedTheme ?? resolvedTheme) === "dark"
          ? "pilot-dark-diff"
          : "pilot-light-diff"
      }
      options={{
        readOnly: true,
        originalEditable: false,
        // The editing menu can refresh its actions after the diff context is disposed.
        renderGutterMenu: false,
        links: false,
        automaticLayout: true,
        renderSideBySide: true,
        useInlineViewWhenSpaceIsLimited: true,
        renderSideBySideInlineBreakpoint: 720,
        ignoreTrimWhitespace: false,
        scrollBeyondLastLine: false,
        wordWrap: "on",
        minimap: { enabled: false },
        fontSize: 13,
        lineHeight: 23,
        padding: { top: 12 },
      }}
    />
  );
}
