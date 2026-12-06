import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

let cached: Set<string> | null | undefined;

function readSlugs(): Set<string> | null {
  try {
    const dir = path.join(process.cwd(), "content", "blog");
    const slugs = new Set<string>();
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".mdx")) continue;
      const head = readFileSync(path.join(dir, file), "utf8").slice(0, 2000);
      const match = head.match(/^slug:\s*["']?([^"'\r\n]+?)["']?\s*$/m);
      if (match) slugs.add(match[1]);
    }
    return slugs;
  } catch {
    return null;
  }
}

/**
 * Slugs of the published posts, for the proxy: it has to know a post is
 * missing before the page starts streaming to answer with a 404 status.
 * Null when the files can't be read, in which case the page decides.
 */
export function publishedBlogSlugs(): Set<string> | null {
  if (process.env.NODE_ENV !== "production") return readSlugs();
  if (cached === undefined) cached = readSlugs();
  return cached;
}

/** The slug in `/blog/<slug>` or `/fr/blog/<slug>`, or null for other paths. */
export function blogSlugFromPath(pathname: string): string | null {
  const match = pathname.match(/^(?:\/(?:en|fr))?\/blog\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}
