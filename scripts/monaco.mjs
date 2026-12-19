// Serve the editor and its workers from the app, including in offline demos.
import { cpSync } from "node:fs";
cpSync("node_modules/monaco-editor/min/vs", "public/monaco/vs", {
  recursive: true,
});
