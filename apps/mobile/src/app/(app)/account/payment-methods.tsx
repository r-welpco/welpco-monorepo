import { useState } from "react";
import { RefreshControl, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import type { SavedPaymentMethod } from "@welpco/api-client/services/payment-service";
import {
  Badge,
  Banner,
  BottomBar,
  Button,
  Card,
  confirmAction,
  EmptyState,
  Heading,
  Icon,
  IconButton,
  IconTile,
  Screen,
  SkeletonListItem,
  SPACE,
  Text,
  useTheme,
  useToast,
} from "@welpco/ui-native";
import { cardBrandName, cardExpiry, defaultCard, isCardExpired, sortCards } from "@/features/payments/card-format";
import { useAddCard } from "@/features/payments/use-add-card";
import { useTranslations } from "@/i18n";
import { useAccountGuardHandler, useErrorMessage } from "@/lib/errors";
import { isStripeConfigured } from "@/payments/stripe";
import { usePaymentMethods, useRemoveCard, useSetDefaultCard } from "@/payments/use-payments";

/** Saved cards: add one, choose the default, remove one. */
export default function PaymentMethodsScreen() {
  const t = useTranslations("mobile.payments");
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
  const handleGuard = useAccountGuardHandler();
  const errorMessage = useErrorMessage();
  const cards = usePaymentMethods();
  const { addCard, adding } = useAddCard();
  const setDefault = useSetDefaultCard();
  const remove = useRemoveCard();
  const [busy, setBusy] = useState<{ id: string; action: "default" | "remove" } | null>(null);
  // Only a pull shows the spinner; refetches after card changes stay quiet.
  const [pulling, setPulling] = useState(false);

  async function onPull() {
    setPulling(true);
    try {
      await cards.refetch();
    } finally {
      setPulling(false);
    }
  }

  const list = cards.data ? sortCards(cards.data) : [];
  const primary = defaultCard(cards.data);
  const label = (card: SavedPaymentMethod) =>
    t("cardValue", { brand: cardBrandName(card.brand, t("brandFallback")), last4: card.last4 ?? "····" });

  async function onAdd() {
    const result = await addCard();
    if (result.status === "saved") toast.show({ message: t("cardAdded"), tone: "success" });
    else if (result.status === "failed") toast.show({ message: result.message, tone: "danger" });
  }

  async function onSetDefault(card: SavedPaymentMethod) {
    setBusy({ id: card.id, action: "default" });
    try {
      await setDefault.mutateAsync(card.id);
      Haptics.selectionAsync().catch(() => {});
      toast.show({ message: t("defaultSet"), tone: "success" });
    } catch (error) {
      if (!handleGuard(error)) toast.show({ message: errorMessage(error, t("actionFailed")), tone: "danger" });
    } finally {
      setBusy(null);
    }
  }

  async function onRemove(card: SavedPaymentMethod) {
    const name = label(card);
    const ok = await confirmAction({
      title: t("removeTitle"),
      message: card.isDefault && list.length > 1 ? t("removeDefaultMessage", { card: name }) : t("removeMessage", { card: name }),
      confirmLabel: t("removeConfirm"),
      cancelLabel: t("removeCancel"),
      destructive: true,
    });
    if (!ok) return;
    setBusy({ id: card.id, action: "remove" });
    try {
      await remove.mutateAsync(card.id);
      toast.show({ message: t("removed"), tone: "neutral" });
    } catch (error) {
      if (!handleGuard(error)) toast.show({ message: errorMessage(error, t("actionFailed")), tone: "danger" });
    } finally {
      setBusy(null);
    }
  }

  const canAdd = isStripeConfigured;
  const showFooter = canAdd && list.length > 0;

  return (
    <Screen
      header={
        <View style={styles.topBar}>
          <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
        </View>
      }
      refreshControl={
        <RefreshControl
          refreshing={pulling}
          onRefresh={() => void onPull()}
          tintColor={colors.textMuted}
        />
      }
      footer={
        showFooter ? (
          <BottomBar>
            <Button variant="soft" onPress={() => void onAdd()} loading={adding}>
              {t("addCard")}
            </Button>
          </BottomBar>
        ) : undefined
      }
    >
      <View style={styles.titles}>
        <Heading size="7">{t("title")}</Heading>
        <Text color="muted">{t("subtitle")}</Text>
      </View>

      {!isStripeConfigured ? (
        <Banner tone="warning" title={t("notConfigured.title")} message={t("notConfigured.message")} />
      ) : null}

      {cards.isLoading ? (
        <Card style={styles.skeletons}>
          <SkeletonListItem />
          <SkeletonListItem />
        </Card>
      ) : cards.isError && !cards.data ? (
        <EmptyState
          icon="cloud-offline-outline"
          color="danger"
          title={t("loadFailed")}
          actionLabel={t("retry")}
          onAction={() => void cards.refetch()}
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon="card-outline"
          title={t("empty.title")}
          message={t("empty.message")}
          actionLabel={canAdd ? t("addCard") : undefined}
          onAction={canAdd ? () => void onAdd() : undefined}
        />
      ) : (
        <View style={styles.list}>
          {primary && list.length > 1 ? (
            <Card
              tone="brand"
              size="4"
              style={styles.primary}
              accessible
              accessibilityLabel={`${t("defaultSummary")}: ${label(primary)}`}
            >
              <Text size="2" color="onBrandMuted">
                {t("defaultSummary")}
              </Text>
              <Text size="6" weight="semibold" color="onBrand" style={styles.number}>
                {label(primary)}
              </Text>
              {cardExpiry(primary) ? (
                <Text size="2" color="onBrandMuted">
                  {isCardExpired(primary)
                    ? t("expired", { date: cardExpiry(primary) ?? "" })
                    : t("expires", { date: cardExpiry(primary) ?? "" })}
                </Text>
              ) : null}
            </Card>
          ) : null}
          {list.map((card) => {
            const expiry = cardExpiry(card);
            const expired = isCardExpired(card);
            const name = label(card);
            const busyHere = busy?.id === card.id;
            return (
              <Card key={card.id} style={[styles.card, card.isDefault && { borderColor: colors.roles.primary[7] }]}>
                <View
                  style={styles.cardRow}
                  accessible
                  accessibilityLabel={[
                    name,
                    card.isDefault ? t("defaultBadge") : null,
                    expiry ? (expired ? t("expired", { date: expiry }) : t("expires", { date: expiry })) : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                >
                  <IconTile icon="card" tone={expired ? "neutral" : "tint"} />
                  <View style={styles.cardBody}>
                    <Text weight="semibold" style={styles.number}>{name}</Text>
                    {expiry ? (
                      <Text size="2" color={expired ? "danger" : "muted"}>
                        {expired ? t("expired", { date: expiry }) : t("expires", { date: expiry })}
                      </Text>
                    ) : null}
                  </View>
                  {card.isDefault ? (
                    <Badge tone="primary" size="1" icon="checkmark">
                      {t("defaultBadge")}
                    </Badge>
                  ) : null}
                </View>
                {expired && card.isDefault ? (
                  <Text size="2" color="danger">
                    {t("expiredHint")}
                  </Text>
                ) : null}
                <View style={styles.actions} accessibilityLabel={t("cardActionsLabel", { card: name })}>
                  {!card.isDefault ? (
                    <Button
                      variant="soft"
                      size="2"
                      onPress={() => void onSetDefault(card)}
                      loading={busyHere && busy?.action === "default"}
                      disabled={!!busy}
                      accessibilityLabel={`${t("setDefault")}, ${name}`}
                    >
                      {t("setDefault")}
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    color="danger"
                    size="2"
                    onPress={() => void onRemove(card)}
                    loading={busyHere && busy?.action === "remove"}
                    disabled={!!busy}
                    accessibilityLabel={`${t("remove")}, ${name}`}
                  >
                    {t("remove")}
                  </Button>
                </View>
              </Card>
            );
          })}
        </View>
      )}

      {canAdd ? (
        <View style={styles.secure}>
          <Icon name="lock-closed" size={14} color="muted" />
          <Text size="1" color="muted" style={styles.secureText}>
            {t("secureNote")}
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  primary: { gap: SPACE["2"] },
  topBar: { flexDirection: "row", paddingVertical: SPACE["2"] },
  titles: { gap: SPACE["1"] },
  skeletons: { gap: SPACE["3"] },
  list: { gap: SPACE["3"] },
  card: { gap: SPACE["3"] },
  cardRow: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  number: { fontVariant: ["tabular-nums"] },
  cardBody: { flex: 1, gap: SPACE["1"] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: SPACE["2"] },
  secure: { flexDirection: "row", alignItems: "flex-start", gap: SPACE["2"] },
  secureText: { flex: 1 },
});
