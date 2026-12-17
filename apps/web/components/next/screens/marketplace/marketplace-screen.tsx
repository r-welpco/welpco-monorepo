"use client";

import { useSearchParams } from "next/navigation";
import { todayLocalIso } from "@welpco/domain";
import { browseLocation, browseQuery } from "./browse-location";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { PastDate } from "@/components/next/ui/past-date";
import { ChevronRight, FileText, Plus, Search, X } from "lucide-react";
import { CustomerPreviewDialog } from "@/components/next/ui/customer-preview-dialog";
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
  Page,
  PageHeader,
  Pager,
  Skeleton,
  Switch,
  cx,
} from "@/components/next/ui";
import { Select } from "@/components/next/ui/select";
import {
  formatBudget,
  formatJobDate,
  formatLocation,
  formatShortDate,
  formatTimeRange,
  JOB_GROUPS,
  type JobGroup,
} from "./helpers";
import "./marketplace.css";

const PAGE_SIZE = 20;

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

  const search = useSearchParams();
  const filters = browseLocation(search);
  const { categoryId, subcategoryId, eligibleOnly } = filters;
  const [customerPage, setCustomerPage] = useState(1);
  const page = isWelper ? filters.page : customerPage;
  const queryString = isWelper ? browseQuery(filters) : "";
  const [group, setGroup] = useState<JobGroup>("open");
  const [preview, setPreview] = useState<{
    id: string;
    name: string;
    photoUrl: string | null;
  } | null>(null);

  function updateFilters(patch: Partial<typeof filters>) {
    const query = browseQuery({ ...filters, page: 1, ...patch });
    window.history.replaceState(null, "", "/dashboard/marketplace" + query);
  }
  const changeCategory = (id: string) => updateFilters({ categoryId: id, subcategoryId: "" });
  const changeSubcategory = (id: string) => updateFilters({ subcategoryId: id });
  const changeEligible = (value: boolean) => updateFilters({ eligibleOnly: value });
  const clearFilters = () => updateFilters({ categoryId: "", subcategoryId: "", eligibleOnly: false });
  const setPage = (value: number) => isWelper ? updateFilters({ page: value }) : setCustomerPage(value);

  const changeGroup = (next: JobGroup) => {
    setGroup(next);
    setPage(1);
  };

  // The server filters and counts the groups; this screen only pages.
  const myPostsParams = useMemo(() => ({ group, page, limit: PAGE_SIZE }), [group, page]);
  const customerQuery = useMyJobPostings(myPostsParams, {
    enabled: isCustomer,
    keepPrevious: true,
  });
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

  const counts = customerQuery.data?.groupCounts;
  const hasAnyPosts = counts ? counts.open + counts.booked + counts.closed > 0 : false;

  const totalPages = Math.max(1, query.data?.totalPages ?? 1);
  const currentPage = Math.min(page, totalPages);
  const jobs = query.data?.data ?? [];
  // A post leaving the group can empty the last page; step back to a real one.
  const outOfRange = !!query.data && !query.isPlaceholderData && page > totalPages;
  if (isCustomer && outOfRange) setCustomerPage(totalPages);
  useEffect(() => {
    if (!isWelper || !outOfRange) return;
    window.history.replaceState(null, "", "/dashboard/marketplace" + browseQuery({ ...browseLocation(search), page: totalPages }));
  }, [outOfRange, isWelper, search, totalPages]);
  const totalCount = query.data?.total;
  const isLoading = query.isLoading;
  const isError = query.isError;
  const hasFilters = isWelper && (Boolean(categoryId) || Boolean(subcategoryId) || eligibleOnly);
  // A customer with posts but none in the chosen group keeps the chips and gets a short note.
  const emptyGroup = isCustomer && hasAnyPosts && jobs.length === 0;

  const groupOptions = JOB_GROUPS.map((value) => ({
    value,
    label: counts
      ? t("list.groupCount", { label: t(`list.groups.${value}`), count: counts[value] })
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
      formatTimeRange(job.scheduledStartTime, job.scheduledEndTime, locale),
      job.durationMinutes
        ? t("list.hours", {
            hours: new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(
              job.durationMinutes / 60,
            ),
          })
        : null,
      formatLocation(job.locationCity, job.locationRegion),
    ]
      .filter(Boolean)
      .join(" · ");
    const budget = formatBudget(job, locale, t);
    const posted = formatShortDate(job.publishedAt, locale);
    const applied = isWelper && Boolean(job.myApplicationId);
    const href = `/dashboard/marketplace/${job.id}${queryString}`;
    const invite = job.canApply && job.scheduledDate >= todayLocalIso();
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
              {isWelper || group === "open" ? <PastDate value={job.scheduledDate} /> : null}
            </div>
            {budget ? (
              <span className="nx-marketplace-budget">
                <span className="nx-sr">{t("list.budgetLabel")} </span>
                {budget}
              </span>
            ) : null}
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
          ) : isWelper ? (
            <div className="nx-marketplace-job-side">
              <LinkBtn href={href} size="sm" aria-label={t(invite ? "list.viewApplyAria" : "list.reviewAria", { title: job.title })}>
                {t(invite ? "list.viewApply" : "list.review")}
              </LinkBtn>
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
          aria-label={isCustomer ? t("list.listLabel") : undefined}
        >
          {jobs.map(renderJob)}
        </ul>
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

function WelperFilters({
  categoryId,
  subcategoryId,
  eligibleOnly,
  onCategoryChange,
  onSubcategoryChange,
  onEligibleChange,
  onClearAll,
  countText,
}: {
  categoryId: string;
  subcategoryId: string;
  eligibleOnly: boolean;
  onCategoryChange: (id: string) => void;
  onSubcategoryChange: (id: string) => void;
  onEligibleChange: (value: boolean) => void;
  onClearAll: () => void;
  countText: string;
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
            <Select
              id={id}
              value={categoryId}
              onChange={(next) => onCategoryChange(next)}
            >
              <option value="">{labels.filters.allCategories}</option>
              {parentCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {categoryDisplayName(c.name)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {categoryId && subcategories.length > 0 ? (
          <Field label={t("list.service")}>
            {({ id }) => (
              <Select
                id={id}
                value={subcategoryId}
                onChange={(next) => onSubcategoryChange(next)}
              >
                <option value="">{labels.filters.allServices}</option>
                {subcategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {categoryDisplayName(c.name)}
                  </option>
                ))}
              </Select>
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
      </div>
    </>
  );
}
