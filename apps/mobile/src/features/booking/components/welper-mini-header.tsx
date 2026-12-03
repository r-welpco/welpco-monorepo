import { StyleSheet, View } from "react-native";
import { Avatar, Card, Skeleton, SPACE, Text } from "@welpco/ui-native";

export interface WelperMiniHeaderProps {
  name: string;
  photoUrl?: string | null;
  verified?: boolean;
  /** Second line, e.g. the chosen service and rate. */
  detail?: string;
  loading?: boolean;
  /** Without the card frame, for use inside another card. */
  bare?: boolean;
}

/** Who you're booking: avatar, name and an optional detail line. */
export function WelperMiniHeader({ name, photoUrl, verified, detail, loading, bare }: WelperMiniHeaderProps) {
  const Frame = bare ? View : Card;
  if (loading) {
    return (
      <Frame style={styles.row}>
        <Skeleton width={48} height={48} radius="full" />
        <View style={styles.body}>
          <Skeleton width="50%" height={16} radius="small" />
          <Skeleton width="70%" height={12} radius="small" />
        </View>
      </Frame>
    );
  }
  return (
    <Frame style={styles.row} accessible accessibilityLabel={[name, detail].filter(Boolean).join(", ")}>
      <Avatar name={name} uri={photoUrl} size="4" verified={verified} decorative />
      <View style={styles.body}>
        <Text weight="semibold" numberOfLines={1}>
          {name}
        </Text>
        {detail ? (
          <Text size="2" color="muted" numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Frame>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: SPACE["3"] },
  body: { flex: 1, gap: SPACE["1"] },
});
