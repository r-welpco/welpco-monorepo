type Filters = { categoryId: string; subcategoryId: string; eligibleOnly: boolean; page: number };

function category(value: string | null) {
  return value && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value) ? value : "";
}

export function browseLocation(params: Pick<URLSearchParams, "get">): Filters {
  const categoryId = category(params.get("category"));
  const page = Number(params.get("page"));
  return {
    categoryId,
    subcategoryId: categoryId ? category(params.get("service")) : "",
    eligibleOnly: params.get("eligible") === "1",
    page: Number.isSafeInteger(page) && page > 0 ? page : 1,
  };
}

export function browseQuery(filters: Filters) {
  const params = new URLSearchParams();
  if (filters.categoryId) params.set("category", filters.categoryId);
  if (filters.subcategoryId) params.set("service", filters.subcategoryId);
  if (filters.eligibleOnly) params.set("eligible", "1");
  if (filters.page > 1) params.set("page", String(filters.page));
  return params.size ? `?${params}` : "";
}
