"use client";

import { useQuery } from "@tanstack/react-query";
import { Fragment, useCallback, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button, Card, Flex, Table, TableBody, TableCell, TableColumnHeaderCell, TableHeader, TableRow, Text } from "@welpco/ui";
import { AdminPageHeader } from "@/components/admin-page-header";
import { AdminErrorCallout } from "@/components/admin-callout";
import { getAdminDashboardSnapshot, type AdminDashboardSnapshot } from "@/lib/services/admin-dashboard-service";
import styles from "../reports.module.css";

export default function CategoriesReport() {
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["adminDashboard", "categories"],
    queryFn: () => getAdminDashboardSnapshot(true),
    retry: false,
  });

  return (
    <Flex direction="column" gap="4">
      <AdminPageHeader title="Welpers by service category"
        description="Each category counts distinct welpers with an active offering. A welper can appear in several categories. Shares use all welper accounts as the denominator."
        actions={<Button disabled={isFetching} onClick={() => void refetch()}>{isError ? "Retry" : "Refresh"}</Button>} />
      {isError && <AdminErrorCallout message="Could not load service categories." />}
      {isFetching && <span role="status">Loading categories…</span>}
      {!isError && data && <Card size="2">
        <WelpersPerCategoryTable rows={data.welpersPerCategory} totalWelpers={data.users.welpers} />
      </Card>}
    </Flex>
  );
}

function WelpersPerCategoryTable({
  rows,
  totalWelpers,
}: {
  rows: AdminDashboardSnapshot["welpersPerCategory"];
  totalWelpers: number;
}) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleRow = useCallback((categoryId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(categoryId)) next.delete(categoryId);
      else next.add(categoryId);
      return next;
    });
  }, []);

  if (rows.length === 0) {
    return (
      <Text size="2" color="gray">
        No service categories configured yet.
      </Text>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableColumnHeaderCell>Category</TableColumnHeaderCell>
          <TableColumnHeaderCell className={styles.welperCount}>Welpers</TableColumnHeaderCell>
          <TableColumnHeaderCell className={styles.categoryShare}>Share</TableColumnHeaderCell>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const share =
            totalWelpers > 0 ? `${Math.round((row.welperCount / totalWelpers) * 100)}%` : "—";
          const isExpanded = expandedIds.has(row.categoryId);
          const hasSubcategories = (row.subcategories ?? []).length > 0;

          return (
            <Fragment key={row.categoryId}>
              <TableRow>
                <TableCell>
                  {hasSubcategories ? (
                    <button type="button" className={styles.category} aria-expanded={isExpanded}
                      onClick={() => toggleRow(row.categoryId)}>
                      {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      {row.categoryName}
                    </button>
                  ) : row.categoryName}
                </TableCell>
                <TableCell>
                  <Text size="2" weight="medium">
                    {row.welperCount}
                  </Text>
                </TableCell>
                <TableCell>
                  <Text size="1" color="gray">
                    {share}
                  </Text>
                </TableCell>
              </TableRow>
              {isExpanded
                ? (row.subcategories ?? []).map((sub) => {
                    const subShare =
                      totalWelpers > 0
                        ? `${Math.round((sub.welperCount / totalWelpers) * 100)}%`
                        : "—";
                    return (
                      <TableRow key={`${row.categoryId}-${sub.subcategoryId}`}>
                        <TableCell className={styles.subcategory}>
                          <Text size="1" color="gray">
                            {sub.subcategoryName}
                          </Text>
                        </TableCell>
                        <TableCell>
                          <Text size="1">{sub.welperCount}</Text>
                        </TableCell>
                        <TableCell>
                          <Text size="1" color="gray">
                            {subShare}
                          </Text>
                        </TableCell>
                      </TableRow>
                    );
                  })
                : null}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}
