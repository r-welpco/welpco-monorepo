import { existsSync, readFileSync } from "node:fs";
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

/** True when the workspace's own lint script fails on warnings, so the commit check matches the push check. */
function failsOnWarnings(workspace) {
  try {
    const lint = JSON.parse(readFileSync(path.join(workspace, "package.json"), "utf8")).scripts?.lint ?? "";
    return lint.includes("--max-warnings=0");
  } catch {
    return false;
  }
}

// One ESLint process for all staged files, with each workspace's own configuration.
async function lintByWorkspace(files, { log }) {
  const { ESLint } = await import("eslint");
  for (const [cwd, paths] of Map.groupBy(files, workspaceOf)) {
    if (!cwd) continue;
    const eslint = new ESLint({
      cwd,
      globInputPaths: false,
      warnIgnored: false,
      cache: true,
      cacheLocation: path.join(cwd, ".turbo/eslint-staged"),
      cacheStrategy: "content",
    });
    const results = await eslint.lintFiles(paths);
    const strict = failsOnWarnings(cwd);
    if (results.some(file => file.errorCount || (strict && file.warningCount))) {
      const formatter = await eslint.loadFormatter("stylish");
      log(formatter.format(results));
      throw new Error(`ESLint failed in ${path.relative(root, cwd)}`);
    }
  }
}

export default {
  "*.{ts,tsx}": { title: "Lint staged TypeScript", task: lintByWorkspace },
  "{apps/web/messages,apps/mobile/src/i18n/messages/web}/*.json": () => "node scripts/sync-mobile-messages.mjs --check",
};
