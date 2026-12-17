import { useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createSupportTicket, getSupportTickets } from "@welpco/api-client/services/dispute-service";
import {
  Banner, Button, Card, Heading, IconButton, ListItem, ListSection, Screen, Select,
  SPACE, Text, TextArea, TextField, type TextFieldRef,
} from "@welpco/ui-native";
import { dateLocale, useLocale, useTranslations } from "@/i18n";
import { WEB_URL } from "@/lib/config";
import { useAuth } from "@/auth/auth-context";

const topics = ["account", "billing", "other"] as const;

export default function SupportScreen() {
  const t = useTranslations("dashboard.customerSupport");
  const router = useRouter();
  const { mode } = useAuth();
  const locale = useLocale();
  const date = new Intl.DateTimeFormat(dateLocale(locale), { dateStyle: "medium", timeStyle: "short" });
  const { ticket } = useLocalSearchParams<{ ticket?: string }>();
  const [expanded, setExpanded] = useState<string | undefined>(ticket);
  const [page, setPage] = useState(1);
  const cache = useQueryClient();
  const list = useQuery({
    queryKey: ["supportTickets", page, ticket],
    queryFn: () => getSupportTickets({ page, limit: 10, highlight: ticket }),
  });
  const [composing, setComposing] = useState(false);
  const [topic, setTopic] = useState<typeof topics[number]>("account");
  const [subject, setSubject] = useState("");
  const [details, setDetails] = useState("");
  const [invalid, setInvalid] = useState(false);
  const summary = useRef<TextFieldRef>(null);
  const create = useMutation({
    mutationFn: createSupportTicket,
    onSuccess: (sent) => {
      setPage(1);
      setExpanded(sent.id);
      setSubject("");
      setDetails("");
      setTopic("account");
      setComposing(false);
      void cache.invalidateQueries({ queryKey: ["supportTickets"] });
    },
  });

  function send() {
    if (create.isPending) return;
    if (subject.trim().length < 5) {
      setInvalid(true);
      summary.current?.focus();
      return;
    }
    create.mutate({ category: topic, subject: subject.trim(), description: details.trim() || undefined });
  }

  return (
    <Screen header={
      <View style={styles.top}>
        <IconButton icon="chevron-back" variant="surface" accessibilityLabel={t("back")} onPress={() => router.back()} />
      </View>
    }>
      <Heading size="7" accessibilityRole="header">{t("title")}</Heading>
      {!composing ? (
        <>
          <ListSection>
            {mode === "customer" && (
              <ListItem icon="calendar-outline" title={t("booking")} subtitle={t("bookingHint")} subtitleLines={0}
                onPress={() => router.push("/bookings")} />
            )}
            <ListItem icon="help-circle-outline" title={t("faq")}
              onPress={() => void Linking.openURL(`${WEB_URL}${locale === "fr" ? "/fr" : ""}/faq`)} />
          </ListSection>
          <Button onPress={() => { create.reset(); setComposing(true); }}>{t("new")}</Button>
        </>
      ) : (
        <Card style={styles.fields}>
          <Heading size="5">{t("new")}</Heading>
          <Select disabled={create.isPending} label={t("topic")} placeholder={t("topic")} closeLabel={t("cancel")}
            options={topics.map(value => ({ value, label: t(value) }))} value={topic} onChange={setTopic} />
          <TextField editable={!create.isPending} ref={summary} label={t("subject")} required maxLength={255}
            value={subject} error={invalid ? t("invalid") : undefined}
            onChangeText={v => { setSubject(v); setInvalid(false); }} />
          <TextArea editable={!create.isPending} label={t("details")} value={details} onChangeText={setDetails}
            helper={t("safe")} maxLength={5000} lines={3} />
          {create.isError && <Banner tone="danger" title={t("failed")} />}
          <Button loading={create.isPending} onPress={send}>{t("send")}</Button>
          <Button variant="soft" disabled={create.isPending} onPress={() => { setInvalid(false); setComposing(false); }}>
            {t("cancel")}
          </Button>
        </Card>
      )}
      {create.isSuccess && <Banner tone="success" title={t("sent")} />}
      <Heading size="5">{t("history")}</Heading>
      {list.isLoading ? <Text color="muted">{t("loading")}</Text> : list.isError ? (
        <Banner tone="warning" title={t("loadError")} actionLabel={t("retry")} onAction={() => void list.refetch()} />
      ) : list.data?.total === 0 ? <Text color="muted">{t("empty")}</Text> : null}
      {list.data?.data.map(item => {
        const status = item.status;
        const label = status === "closed" || status === "resolved" || status === "in_progress" ? t(status) : t("open");
        const open = expanded === item.id;
        return (
          <ListSection key={item.id}>
            <ListItem icon={item.replies?.length ? "chatbubbles-outline" : "mail-outline"}
              title={item.subject} subtitle={label + " · " + date.format(new Date(item.createdAt))}
              expanded={open}
              onPress={() => setExpanded(open ? undefined : item.id)} />
            {open && (
              <View style={styles.thread}>
                {item.description && <Text>{item.description}</Text>}
                {!item.replies?.length && <Text color="muted">{t("noReplies")}</Text>}
                {item.replies?.map((reply, index) => (
                  <View key={index} style={styles.fields}>
                    <Text weight="semibold">{t("reply")} · {date.format(new Date(reply.createdAt))}</Text>
                    <Text>{reply.body}</Text>
                  </View>
                ))}
              </View>
            )}
          </ListSection>
        );
      })}
      {page > 1 && <Button variant="soft" onPress={() => setPage(page - 1)}>{t("newer")}</Button>}
      {page < (list.data?.totalPages ?? 1) && <Button variant="soft" onPress={() => setPage(page + 1)}>{t("older")}</Button>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", paddingVertical: SPACE["2"] },
  fields: { gap: SPACE["3"] },
  thread: { gap: SPACE["4"], padding: SPACE["4"] },
});
