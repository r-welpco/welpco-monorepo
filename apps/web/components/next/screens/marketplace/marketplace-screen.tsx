"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, FileText, Plus, Search, X } from "lucide-react";
import { CustomerPreviewDialog } from "@/components/features/dashboard/customer-preview-dialog";
import { useAuthStore } from "@/stores/authStore";
import { useBrowseJobPostings, useMyJobPostings } from "@/lib/hooks/use-job-posting";
import { useContentCategories, useCategoriesByParent } from "@/lib/hooks/use-content";
import type { JobPostingListItem } from "@/lib/services/job-posting.service";
import {
  useCustomerPreviewLabels,
  useMarketplaceLabels,
} from "@/lib/i18n/use-dashboard-labels";
import { useCategoryDisplayName } from "@/lib/i18n/category-display-name";
import {
  Avatar,
  Badge,
  Btn,
  Card,
  Chips,
  EmptyState,
  ErrorState,
  Field,
  LinkBtn,
  NativeSelect,
  Page,
  PageHeader,
  Pager,
  Skeleton,
  Switch,
  cx,
} from "@/components/next/ui";
import {
  formatJobDate,
  formatLocation,
  formatShortDate,
  formatTimeRange,
  JOB_GROUPS,
  jobGroup,
  type JobGroup,
} from "./helpers";
import "./marketplace.css";

const PAGE_SIZE = 20;
/**
 * A customer's posts are fetched in one request (the API allows at most 100
 * per page) so the three groups can be counted and paged here.
 */
const MY_POSTS_LIMIT = 100;
type Layout = "list" | "grid";

export function MarketplaceScreen() {
  const locale = useLocale();
  const t = useTranslations("next.marketplace");
  const tCommon = useTranslations("next.shell.common");
  const labels = useMarketplaceLabels();
  const customerPreviewLabels = useCustomerPreviewLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const { user } = useAuthStore();
  const isCustomer = user?.role === "customer";
  const isWelper = user?.role === "welper";

  const [categoryId, setCategoryId] = useState("");
  const [subcategoryId, setSubcategoryId] = useState("");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [layout, setLayout] = useState<Layout>("list");
  const [group, setGroup] = useState<JobGroup>("open");
  const [preview, setPreview] = useState<{
    id: string;
    name: string;
    photoUrl: string | null;
  } | null>(null);

  const changeCategory = (id: string) => {
    setCategoryId(id);
    setSubcategoryId("");
    setPage(1);
  };
  const changeSubcategory = (id: string) => {
    setSubcategoryId(id);
    setPage(1);
  };
  const changeEligible = (value: boolean) => {
    setEligibleOnly(value);
    setPage(1);
  };
  const clearFilters = () => {
    setCategoryId("");
    setSubcategoryId("");
    setEligibleOnly(false);
    setPage(1);
  };

  const changeGroup = (next: JobGroup) => {
    setGroup(next);
    setPage(1);
  };

  const myPostsParams = useMemo(() => ({ page: 1, limit: MY_POSTS_LIMIT }), []);
  const customerQuery = useMyJobPostings(myPostsParams, { enabled: isCustomer });
  const welperQuery = useBrowseJobPostings(
    {
      categoryId: categoryId || undefined,
      subcategoryId: subcategoryId || undefined,
      ...(eligibleOnly ? { eligibleOnly: true } : {}),
      page,
      limit: PAGE_SIZE,
    },
    { enabled: isWelper },
  );
  const query = isCustomer ? customerQuery : welperQuery;

  const myPosts = customerQuery.data;
  const grouped = useMemo(() => {
    const result: Record<JobGroup, JobPostingListItem[]> = { open: [], booked: [], closed: [] };
    for (const job of myPosts?.data ?? []) result[jobGroup(job.status)].push(job);
    return result;
  }, [myPosts]);
  const truncated = isCustomer && myPosts != null && myPosts.total > myPosts.data.length;
  const hasAnyPosts = (myPosts?.data.length ?? 0) > 0;

  const inGroup = grouped[group];
  const totalPages = isCustomer
    ? Math.max(1, Math.ceil(inGroup.length / PAGE_SIZE))
    : (query.data?.totalPages ?? 1);
  const currentPage = Math.min(page, totalPages);
  const jobs = isCustomer
    ? inGroup.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)
    : (query.data?.data ?? []);
  const totalCount = query.data?.total;
  const isLoading = query.isLoading;
  const isError = query.isError;
  const hasFilters = isWelper && (Boolean(categoryId) || Boolean(subcategoryId) || eligibleOnly);
  const showLayoutToggle = !isLoading && !isError && jobs.length > 0;
  // A customer with posts but none in the chosen group keeps the chips and gets a short note.
  const emptyGroup = isCustomer && hasAnyPosts && jobs.length === 0;

  const groupOptions = JOB_GROUPS.map((value) => ({
    value,
    label: myPosts
      ? t("list.groupCount", { label: t(`list.groups.${value}`), count: grouped[value].length })
      : t(`list.groups.${value}`),
  }));

  const countText =
    isLoading || typeof totalCount !== "number"
      ? ""
      : totalCount === 0
        ? labels.filters.noJobsFound
        : labels.filters.jobCount(totalCount);

  const renderJob = (job: JobPostingListItem) => {
    const rawCategory = job.subcategoryLabel ?? job.categoryLabel;
    const category = rawCategory ? categoryDisplayName(rawCategory) : labels.card.defaultCategory;
    const when = [
      formatJobDate(job.scheduledDate, locale),
      formatTimeRange(job.scheduledStartTime, job.scheduledEndTime),
      formatLocation(job.locationCity, job.locationRegion),
    ]
      .filter(Boolean)
      .join(" · ");
    const posted = formatShortDate(job.publishedAt, locale);
    const applied = isWelper && Boolean(job.myApplicationId);
    const href = `/dashboard/marketplace/${job.id}`;
    const customerName = isWelper ? job.customerDisplayName : undefined;
    const customerId = isWelper ? job.customerId : undefined;

    return (
      <li key={job.id}>
        <Card as="article" className="nx-marketplace-job">
          <div className="nx-marketplace-job-body">
            <div className="nx-marketplace-job-head">
              <h2 className="nx-h2">
                <Link href={href} className="nx-marketplace-job-link">
                  {job.title}
                </Link>
              </h2>
              <Badge tone="gray">{category}</Badge>
            </div>
            {when ? <span className="nx-muted">{when}</span> : null}
            <span className="nx-muted nx-marketplace-meta">
              {customerName ? (
                <>
                  <span>{t("list.postedBy")}</span>
                  {customerId ? (
                    <button
                      type="button"
                      className="nx-marketplace-person"
                      aria-label={t("list.customerAria", { name: customerName })}
                      onClick={() =>
                        setPreview({
                          id: customerId,
                          name: customerName ?? customerPreviewLabels.unknownName,
                          photoUrl: job.customerPhotoUrl ?? null,
                        })
                      }
                    >
                      <Avatar src={job.customerPhotoUrl} name={customerName} size={24} tone="cream" />
                      {customerName}
                    </button>
                  ) : (
                    <span className="nx-strong">{customerName}</span>
                  )}
                </>
              ) : null}
              {posted ? <span>{labels.card.posted(posted)}</span> : null}
            </span>
          </div>
          {isCustomer || applied ? (
            <div className="nx-marketplace-job-side">
              {isCustomer ? (
                <span className="nx-marketplace-count">
                  {job.applicationCount === 0
                    ? labels.card.noApplicationsYet
                    : labels.card.applicationCount(job.applicationCount)}
                </span>
              ) : null}
              {applied ? <Badge tone="green">{labels.card.applied}</Badge> : null}
            </div>
          ) : null}
          <ChevronRight size={20} aria-hidden className="nx-marketplace-chevron" />
        </Card>
      </li>
    );
  };

  return (
    <Page>
      <PageHeader
        title={isCustomer ? t("list.titleCustomer") : t("list.titleWelper")}
        subtitle={isCustomer ? labels.list.subtitleCustomer : labels.list.subtitleWelper}
        actions={
          isCustomer ? (
            <LinkBtn href="/dashboard/marketplace/new">
              <Plus size={18} aria-hidden />
              {labels.list.postJob}
            </LinkBtn>
          ) : undefined
        }
      />

      {isWelper ? (
        <WelperFilters
          categoryId={categoryId}
          subcategoryId={subcategoryId}
          eligibleOnly={eligibleOnly}
          onCategoryChange={changeCategory}
          onSubcategoryChange={changeSubcategory}
          onEligibleChange={changeEligible}
          onClearAll={clearFilters}
          countText={countText}
          trailing={
            showLayoutToggle ? <LayoutToggle value={layout} onChange={setLayout} /> : null
          }
        />
      ) : null}

      {isCustomer && (isLoading || hasAnyPosts) ? (
        <div className="nx-marketplace-toolbar">
          <div className="nx-marketplace-toolbar-info">
            <Chips
              label={t("list.groupsLabel")}
              options={groupOptions}
              value={group}
              onChange={changeGroup}
            />
          </div>
          {showLayoutToggle ? <LayoutToggle value={layout} onChange={setLayout} /> : null}
        </div>
      ) : null}

      {isError ? (
        <ErrorState
          message={query.error instanceof Error ? query.error.message : labels.list.loadFailed}
          retryLabel={tCommon("retry")}
          onRetry={() => void query.refetch()}
        />
      ) : null}

      {isLoading ? (
        <ul
          className="nx-marketplace-jobs"
          data-layout={layout}
          role="status"
          aria-label={tCommon("loading")}
        >
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i}>
              <Card as="div" className="nx-marketplace-job">
                <div className="nx-marketplace-job-body" style={{ gap: 10 }}>
                  <Skeleton width="55%" height={22} />
                  <Skeleton width="80%" height={16} />
                  <Skeleton width="40%" height={16} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      ) : null}

      {!isLoading && !isError && emptyGroup ? (
        <p className="nx-muted nx-marketplace-note" role="status">
          {t(`list.empty.${group}`)}
        </p>
      ) : null}

      {!isLoading && !isError && jobs.length === 0 && !emptyGroup ? (
        <EmptyState
          icon={isCustomer ? <FileText size={28} /> : <Search size={28} />}
          title={
            isCustomer
              ? labels.list.empty.customerTitle
              : hasFilters
                ? labels.list.empty.welperFilteredTitle
                : labels.list.empty.welperNoFiltersTitle
          }
          action={
            isCustomer ? (
              <LinkBtn href="/dashboard/marketplace/new">
                <Plus size={18} aria-hidden />
                {labels.list.empty.customerCta}
              </LinkBtn>
            ) : hasFilters ? (
              <Btn variant="secondary" onClick={clearFilters}>
                {labels.list.empty.clearFilters}
              </Btn>
            ) : undefined
          }
        >
          {isCustomer
            ? labels.list.empty.customerDescription
            : hasFilters
              ? labels.list.empty.welperFilteredDescription
              : labels.list.empty.welperNoFiltersDescription}
        </EmptyState>
      ) : null}

      {!isLoading && !isError && jobs.length > 0 ? (
        <ul
          className="nx-marketplace-jobs"
          data-layout={layout}
          aria-label={isCustomer ? t("list.listLabel") : undefined}
        >
          {jobs.map(renderJob)}
        </ul>
      ) : null}

      {truncated && !isError ? (
        <p className="nx-muted nx-marketplace-note">
          {t("list.truncated", { count: MY_POSTS_LIMIT })}
        </p>
      ) : null}

      {!isLoading && !isError ? (
        <Pager
          page={currentPage}
          totalPages={totalPages}
          onPage={(next) => setPage(Math.min(Math.max(1, next), totalPages))}
          labels={{
            nav: tCommon("pages"),
            previous: tCommon("previous"),
            next: tCommon("next"),
            status: tCommon("pageOf", { page: currentPage, total: totalPages }),
          }}
        />
      ) : null}

      {isWelper ? (
        <CustomerPreviewDialog
          customerId={preview?.id ?? null}
          open={preview !== null}
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
          fallbackName={preview?.name}
          fallbackPhotoUrl={preview?.photoUrl}
        />
      ) : null}
    </Page>
  );
}

function LayoutToggle({ value, onChange }: { value: Layout; onChange: (value: Layout) => void }) {
  const t = useTranslations("next.marketplace");
  const labels = useMarketplaceLabels();
  return (
    <Chips<Layout>
      label={labels.viewToggle.label}
      value={value}
      onChange={onChange}
      options={[
        { value: "list", label: t("list.layoutList") },
        { value: "grid", label: t("list.layoutGrid") },
      ]}
    />
  );
}

function WelperFilters({
  categoryId,
  subcategoryId,
  eligibleOnly,
  onCategoryChange,
  onSubcategoryChange,
  onEligibleChange,
  onClearAll,
  countText,
  trailing,
}: {
  categoryId: string;
  subcategoryId: string;
  eligibleOnly: boolean;
  onCategoryChange: (id: string) => void;
  onSubcategoryChange: (id: string) => void;
  onEligibleChange: (value: boolean) => void;
  onClearAll: () => void;
  countText: string;
  trailing: React.ReactNode;
}) {
  const t = useTranslations("next.marketplace");
  const labels = useMarketplaceLabels();
  const categoryDisplayName = useCategoryDisplayName();
  const { data: categories = [] } = useContentCategories(false);
  const parentCategories = categories.filter((c) => c.level === 1);
  const { data: subcategories = [] } = useCategoriesByParent(
    categoryId || null,
    Boolean(categoryId),
  );

  const selectedCategory = parentCategories.find((c) => c.id === categoryId);
  const selectedSubcategory = subcategories.find((c) => c.id === subcategoryId);
  const hasFilters = Boolean(categoryId) || Boolean(subcategoryId) || eligibleOnly;

  const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (selectedCategory) {
    chips.push({
      key: "category",
      label: categoryDisplayName(selectedCategory.name),
      onRemove: () => onCategoryChange(""),
    });
  }
  if (selectedSubcategory) {
    chips.push({
      key: "service",
      label: categoryDisplayName(selectedSubcategory.name),
      onRemove: () => onSubcategoryChange(""),
    });
  }
  if (eligibleOnly) {
    chips.push({
      key: "eligible",
      label: labels.filters.canApplyChip,
      onRemove: () => onEligibleChange(false),
    });
  }

  return (
    <>
      <Card aria-label={labels.filters.title} className="nx-marketplace-filters">
        <Field label={labels.new.category}>
          {({ id }) => (
            <NativeSelect
              id={id}
              value={categoryId}
              onChange={(event) => onCategoryChange(event.target.value)}
            >
              <option value="">{labels.filters.allCategories}</option>
              {parentCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryDisplayName(c.name)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        {categoryId && subcategories.length > 0 ? (
          <Field label={t("list.service")}>
            {({ id }) => (
              <NativeSelect
                id={id}
                value={subcategoryId}
                onChange={(event) => onSubcategoryChange(event.target.value)}
              >
                <option value="">{labels.filters.allServices}</option>
                {subcategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryDisplayName(c.name)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        ) : null}
        <div className="nx-marketplace-switch">
          <span className="nx-label" aria-hidden>
            {labels.filters.eligibleOnly}
          </span>
          <Switch
            checked={eligibleOnly}
            onChange={onEligibleChange}
            label={labels.filters.eligibleOnly}
          />
        </div>
        {hasFilters ? (
          <Btn variant="secondary" onClick={onClearAll}>
            {labels.filters.clearAll}
          </Btn>
        ) : null}
      </Card>

      <div className="nx-marketplace-toolbar">
        <div className="nx-marketplace-toolbar-info">
          <span className="nx-muted" role="status">
            {countText}
          </span>
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className={cx("nx-chip", "nx-marketplace-filter-chip")}
              aria-label={labels.filters.removeFilterAria(chip.label)}
              onClick={chip.onRemove}
            >
              {chip.label}
              <X size={14} aria-hidden />
            </button>
          ))}
        </div>
        {trailing}
      </div>
    </>
  );
}
