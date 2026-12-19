import { useState } from "react";
import { View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { getProfileViewStats } from "@welpco/api-client/services/share-service";
import { Button, Heading, ProgressBar, SegmentedControl, Sheet, Skeleton, Text } from "@welpco/ui-native";
import { useLocale, useTranslations } from "@/i18n";

export function ProfileViewsSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("dashboard.share.views");
  const common = useTranslations("mobile.shell.common");
  const locale = useLocale();
  const [period, setPeriod] = useState<"recent" | "lifetime">("recent");
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["profileViewStats", id],
    queryFn: getProfileViewStats,
    staleTime: 0,
  });
  const total = period === "recent" ? data?.last30DaysTotal : data?.total;
  const rows = period === "recent" ? data?.last30DaysBySrc : data?.totalsBySrc;

  return (
    <Sheet visible title={t("title")} onClose={onClose} closeLabel={common("close")}>
      <View style={{ padding: 20, gap: 18 }}>
        {isPending ? <Skeleton height={96} /> : isError ? (
          <>
            <Text>{t("error")}</Text>
            <Button onPress={() => void refetch()}>{common("retry")}</Button>
          </>
        ) : (
          <>
            <SegmentedControl<"recent" | "lifetime">
              accessibilityLabel={t("title")}
              value={period}
              onChange={setPeriod}
              segments={[
                { value: "recent", label: t("recent") },
                { value: "lifetime", label: t("lifetime") },
              ]}
            />
            <Heading size="8" color="primary">{total?.toLocaleString(locale)}</Heading>
            {!total ? <Text>{t(data.total ? "quiet" : "empty")}</Text> : rows && (
              <>
                <Text weight="semibold">{t("sources")}</Text>
                {rows.map(({ src, count }) => (
                  <View key={src} style={{ gap: 6 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text>{t(`src.${src}`)}</Text>
                      <Text weight="semibold">{count.toLocaleString(locale)}</Text>
                    </View>
                    <ProgressBar size="2" value={count / total} accessibilityLabel={t(`src.${src}`)} />
                  </View>
                ))}
              </>
            )}
            <Text size="2" color="muted">{t("note")}</Text>
          </>
        )}
      </View>
    </Sheet>
  );
}
