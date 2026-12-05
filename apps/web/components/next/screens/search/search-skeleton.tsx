import { Page, Skeleton } from "@/components/next/ui";
import "./search.css";

/** Placeholder cards shown while a page of results loads. */
export function SearchResultsSkeleton({ label, count = 3 }: { label?: string; count?: number }) {
  return (
    <div className="nx-search-results" role={label ? "status" : undefined} aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="nx-card nx-search-card" aria-hidden>
          <Skeleton width={64} height={64} style={{ borderRadius: 999, flexShrink: 0 }} />
          <div className="nx-search-card-body">
            <Skeleton width="40%" height={20} />
            <Skeleton width="70%" height={16} />
            <Skeleton width="55%" height={16} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Route-level placeholder: search card, heading row, result cards. */
export function SearchScreenSkeleton() {
  return (
    <Page>
      <Skeleton height={106} style={{ borderRadius: 16 }} />
      <Skeleton width="min(320px, 80%)" height={32} />
      <SearchResultsSkeleton />
    </Page>
  );
}
