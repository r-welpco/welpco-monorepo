import { ResultState } from "@/components/result-state";
import { SignInAgain } from "./sign-in-again";
import Link from "next/link";
import { ApiClientError } from "@/lib/api/client";
import s from "./collection.module.css";

export type Query = Record<string, string | string[] | undefined>;

export function readQuery(query: Query, key: string) {
  const value = query[key];
  return typeof value === "string" ? value.trim() : "";
}

export function pageNumber(query: Query) {
  const n = Number(readQuery(query, "page"));
  return Number.isSafeInteger(n) && n > 0 ? n : 1;
}

export function listHref(path: string, params: Record<string, string | undefined>, page = 1) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) q.set(key, value);
  if (page > 1) q.set("page", String(page));
  return q.size ? path + "?" + q : path;
}

export function Paging({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  return <nav aria-label="Results pages" className={s.spread}>
    {page > 1 && <Link className={s.soft} href={href(page - 1)}>← Previous</Link>}
    <span>Page {page} of {pages}</span>
    {page < pages && <Link className={s.soft} href={href(page + 1)}>Next →</Link>}
  </nav>;
}

export function LoadFailure({ error, retry, label }: { error: unknown; retry: string; label: string }) {
  const expired = error instanceof ApiClientError && error.statusCode === 401;
  const denied = error instanceof ApiClientError && error.statusCode === 403;
  return <ResultState error title={denied ? "You don’t have access to " + label + "." : expired ? "Your session expired." : "Could not load " + label + "."}>
    {expired ? <SignInAgain /> : denied ? <Link href="/">Go to dashboard</Link> : <a href={retry}>Retry</a>}
  </ResultState>;
}
