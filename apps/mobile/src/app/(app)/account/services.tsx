import { useCallback, useMemo } from "react";
import { useRouter, type Href } from "expo-router";
import {
  Badge,
  Banner,
  BottomBar,
  Button,
  EmptyState,
  Heading,
  ListItem,
  ListSection,
  Screen,
  Skeleton,
  Text,
} from "@welpco/ui-native";
import { useDiscoveryCategories } from "@/data/discovery";
import { useMyOfferings } from "@/data/welper-setup";
import { useCategoryDisplayName } from "@/features/booking/copy";
import { BackHeader } from "@/features/welper-setup/back-header";
import { formatCents } from "@/features/welper-setup/forms";
import { useLocale, useTranslations } from "@/i18n";
import { useRefetchOnFocus } from "@/features/welper-home/hooks";

/** The welper's services, each with its hourly rate. */
export default function ServicesScreen() {
  const t = useTranslations("mobile.setup");
  const ts = useTranslations("mobile.setup.services");
  const locale = useLocale();
  const router = useRouter();
  const offerings = useMyOfferings();
  const categories = useDiscoveryCategories();
  const displayName = useCategoryDisplayName();
  const { refetch } = offerings;
  useRefetchOnFocus(useCallback(() => void refetch(), [refetch]));

  const categoryName = useMemo(() => {
    const byId = new Map((categories.data ?? []).map((category) => [category.id, category]));
    return (id: string) => {
      const category = byId.get(id);
      const main = category?.parentId ? byId.get(category.parentId) : category;
      return main ? displayName(main.name) : "";
    };
  }, [categories.data, displayName]);

  const open = (id?: string) =>
    router.push((id ? `/account/service?id=${encodeURIComponent(id)}` : "/account/service") as Href);
  const list = offerings.data ?? [];

  return (
    <Screen
      header={<BackHeader label={t("back")} />}
      footer={
        <BottomBar>
          <Button onPress={() => open()}>{ts("add")}</Button>
        </BottomBar>
      }
    >
      <Heading size="7">{ts("title")}</Heading>
      <Text color="muted">{ts("help")}</Text>

      {offerings.isLoading ? (
        <>
          <Skeleton height={64} />
          <Skeleton height={64} />
        </>
      ) : offerings.isError ? (
        <Banner tone="danger" title={t("loadFailed")} actionLabel={t("retry")} onAction={() => void refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon="pricetags-outline" title={ts("emptyTitle")} message={ts("emptyMessage")} />
      ) : (
        <ListSection>
          {list.map((offering) => (
            <ListItem
              key={offering.id}
              title={categoryName(offering.categoryId) || offering.title}
              subtitle={offering.description}
              subtitleLines={1}
              value={ts("rate", { rate: formatCents(Math.round(offering.hourlyRate * 100), "CAD", locale) })}
              trailing={offering.active ? undefined : <Badge tone="warning">{ts("paused")}</Badge>}
              onPress={() => open(offering.id)}
            />
          ))}
        </ListSection>
      )}
    </Screen>
  );
}
