import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { IconButton, SPACE } from "@welpco/ui-native";

/** The back button row shared by the setup screens. */
export function BackHeader({ label }: { label: string }) {
  const router = useRouter();
  return (
    <View style={styles.bar}>
      <IconButton
        icon="chevron-back"
        variant="surface"
        accessibilityLabel={label}
        onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
      />
    </View>
  );
}

const styles = StyleSheet.create({ bar: { flexDirection: "row", paddingVertical: SPACE["2"] } });
