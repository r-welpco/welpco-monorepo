import { existsSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const CONFIG_NAMES = ["eslint.config.js", "eslint.config.cjs", "eslint.config.mjs"];

/** The app or package a file belongs to, when it has its own lint config. */
function workspaceOf(file) {
  let dir = path.dirname(file);
  while (dir !== root && dir.startsWith(root)) {
    if (CONFIG_NAMES.some((name) => existsSync(path.join(dir, name)))) return dir;
    dir = path.dirname(dir);
  }
  return null;
}

/** Lint each staged file with the rules of the app or package it lives in. */
function lintByWorkspace(files) {
  const groups = new Map();
  for (const file of files) {
    const workspace = workspaceOf(file);
    if (!workspace) continue;
    groups.set(workspace, [...(groups.get(workspace) ?? []), file]);
  }
  return [...groups].map(
    ([workspace, list]) =>
      `pnpm --dir "${path.relative(root, workspace)}" exec eslint --no-warn-ignored ${list.map((file) => `"${file}"`).join(" ")}`,
  );
}

export default {
  "*.{ts,tsx}": lintByWorkspace,
  "{apps/web/messages,apps/mobile/src/i18n/messages/web}/*.json": () => "node scripts/sync-mobile-messages.mjs --check",
};
