import { useCallback, useMemo } from "react";
import { useRouter, type Href } from "expo-router";
import {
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
  Toggle,
  useToast,
} from "@welpco/ui-native";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { useDiscoveryCategories } from "@/data/discovery";
import { useMyOfferings, useSaveOffering } from "@/data/welper-setup";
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
  const save = useSaveOffering();
  const toast = useToast();
  const errorMessage = useErrorMessage();
  const handleGuard = useAccountGuardHandler();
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

  async function setActive(id: string, active: boolean) {
    try {
      await save.mutateAsync({ id, data: { active } });
    } catch (error) {
      if (!handleGuard(error)) toast.show({ message: errorMessage(error, t("saveFailed")), tone: "danger" });
    }
  }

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
              subtitle={[
                ts("rate", { rate: formatCents(Math.round(offering.hourlyRate * 100), "CAD", locale) }),
                offering.active ? null : ts("paused"),
              ]
                .filter(Boolean)
                .join(" · ")}
              subtitleLines={1}
              trailing={
                <Toggle
                  value={offering.active}
                  disabled={save.isPending}
                  onValueChange={(active) => void setActive(offering.id, active)}
                  accessibilityLabel={ts("activeLabel")}
                />
              }
              onPress={() => open(offering.id)}
            />
          ))}
        </ListSection>
      )}
    </Screen>
  );
}
